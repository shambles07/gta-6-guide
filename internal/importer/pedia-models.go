package importer

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"sync"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	// A GLB file starts with a list of its parts, stored as JSON after a
	// 20-byte header. Reading only that avoids downloading whole 3D models.
	glbHeaderSize    = 20
	glbMagic         = "glTF"
	modelPrefixBytes = 512 << 10
	modelDownloads   = 8
)

var (
	seatNode = regexp.MustCompile(`^seat_(?:(?:dside|pside|mside|middle)_[a-z]\d*|[fr])$`)
	doorNode = regexp.MustCompile(`^door_[dp]side_[fr]\d*$`)

	// Seat markers match published seat counts for these classes. Vans, buses,
	// aircraft, and service vehicles often carry extra or missing markers.
	classesWithSeats = []string{
		"Bikes", "Coupes", "Muscle Cars", "Off-Road Vehicles", "Pickups", "SUVs", "Sedans", "Sports Cars",
		"Supercars", "Trucks", "Watercraft",
	}
	classesWithDoors = []string{
		"Coupes", "Muscle Cars", "Off-Road Vehicles", "Pickups", "SUVs", "Sedans", "Sports Cars", "Supercars",
		"Trucks", "Vans",
	}
)

type pediaModel struct {
	PageKind string     `json:"page_kind"`
	PageKey  string     `json:"page_key"`
	Kind     string     `json:"model_kind"`
	Asset    string     `json:"asset"`
	File     string     `json:"glb"`
	Picture  string     `json:"poster"`
	Size     [3]float64 `json:"size_m"`
}

// modelParts counts the seats and doors found in a 3D model.
type modelParts struct {
	seats, doors int
}

// PediaModels builds a layer of pictures, sizes, seats, and doors from the 3D
// models that LeonidaPedia extracted from the game.
func PediaModels(ctx context.Context) (vehicle.Layer, error) {
	archives, err := openArchives(ctx, "data-vehicles", "data-models-manifest")
	if err != nil {
		return vehicle.Layer{}, err
	}
	var vehicles []pediaVehicle
	if err := readLines(archives["data-vehicles"], "menu_vehicles.jsonl", &vehicles); err != nil {
		return vehicle.Layer{}, err
	}
	modelByVehicle := map[string]pediaModel{}
	bodyByAsset := map[string]string{}
	err = eachLine(archives["data-models-manifest"], "models.jsonl", func(line []byte) error {
		if !bytes.Contains(line, []byte(`"vehicle`)) {
			return nil
		}
		var model pediaModel
		if err := json.Unmarshal(line, &model); err != nil {
			return err
		}
		if _, known := modelByVehicle[model.PageKey]; model.PageKind == "vehicle" && !known {
			modelByVehicle[model.PageKey] = model
		}
		if model.Kind == "vehicle_body" {
			bodyByAsset[model.Asset] = model.File
		}
		return nil
	})
	if err != nil {
		return vehicle.Layer{}, err
	}

	files := map[string]string{}
	for _, item := range vehicles {
		asset := modelByVehicle[item.ID].Asset
		if file, known := bodyByAsset[asset]; known {
			files[asset] = file
		}
	}
	parts, err := countModelParts(ctx, files)
	if err != nil {
		return vehicle.Layer{}, err
	}
	records := modelRecords(vehicles, modelByVehicle, parts)
	if len(records) == 0 {
		return vehicle.Layer{}, errors.New("no vehicle models found in the LeonidaPedia data")
	}
	return vehicle.Layer{
		Source: vehicle.Source{
			ID: "leonidapedia-models", Name: "3D models, decoded by LeonidaPedia", URL: pediaPage,
		},
		CheckedOn:  today(),
		Supplement: true,
		Vehicles:   records,
	}, nil
}

func modelRecords(vehicles []pediaVehicle, models map[string]pediaModel, parts map[string]modelParts) []vehicle.Record {
	// Standouts use their base vehicle's model, so they share its class too.
	classByAsset := map[string]string{}
	for _, item := range vehicles {
		if !item.Standout {
			classByAsset[models[item.ID].Asset] = item.Class
		}
	}
	records := []vehicle.Record{}
	for _, item := range vehicles {
		model, known := models[item.ID]
		if !known {
			continue
		}
		record := vehicle.Record{
			Name: trailingYear(item.Name), URL: pediaPage, Photo: model.Picture, Attributes: map[string]any{},
		}
		for index, key := range []string{"widthMetres", "heightMetres", "lengthMetres"} {
			if model.Size[index] > 0 {
				record.Attributes[key] = roundTo(model.Size[index], 2)
			}
		}
		class := classByAsset[model.Asset]
		counted := parts[model.Asset]
		if counted.seats > 0 && slices.Contains(classesWithSeats, class) {
			record.Attributes["seats"] = float64(counted.seats)
		}
		if counted.seats > 0 && slices.Contains(classesWithDoors, class) {
			record.Attributes["doors"] = float64(counted.doors)
		}
		records = append(records, record)
	}
	return records
}

// countModelParts reads the start of every model, a few at a time.
func countModelParts(ctx context.Context, files map[string]string) (map[string]modelParts, error) {
	counted := map[string]modelParts{}
	var problems []error
	var lock sync.Mutex
	var downloads sync.WaitGroup
	slots := make(chan struct{}, modelDownloads)
	for asset, file := range files {
		downloads.Go(func() {
			slots <- struct{}{}
			defer func() { <-slots }()
			nodes, err := modelNodes(ctx, file)
			lock.Lock()
			defer lock.Unlock()
			if err != nil {
				problems = append(problems, fmt.Errorf("%s: %w", asset, err))
				return
			}
			counted[asset] = countParts(nodes)
		})
	}
	downloads.Wait()
	return counted, errors.Join(problems...)
}

func countParts(nodes []string) modelParts {
	var result modelParts
	slices.Sort(nodes)
	for _, node := range slices.Compact(nodes) {
		switch {
		case seatNode.MatchString(node):
			result.seats++
		case doorNode.MatchString(node):
			result.doors++
		}
	}
	return result
}

func modelNodes(ctx context.Context, file string) ([]string, error) {
	content, err := getBytes(ctx, file, map[string]string{"Range": fmt.Sprintf("bytes=0-%d", modelPrefixBytes-1)})
	if err != nil {
		return nil, err
	}
	return parseModelNodes(content)
}

func parseModelNodes(content []byte) ([]string, error) {
	if len(content) < glbHeaderSize || string(content[:len(glbMagic)]) != glbMagic {
		return nil, errors.New("not a GLB model")
	}
	size := int(binary.LittleEndian.Uint32(content[12:16]))
	if size > len(content)-glbHeaderSize {
		return nil, errors.New("the model's part list is larger than expected")
	}
	var document struct {
		Nodes []struct {
			Name string `json:"name"`
		} `json:"nodes"`
	}
	if err := json.Unmarshal(content[glbHeaderSize:glbHeaderSize+size], &document); err != nil {
		return nil, err
	}
	names := make([]string, 0, len(document.Nodes))
	for _, node := range document.Nodes {
		names = append(names, node.Name)
	}
	return names, nil
}
