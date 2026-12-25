// Package catalog merges vehicle sources into one list.
package catalog

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

// bundledOrder lists the bundled sources from most to least trusted.
var bundledOrder = []string{
	"field-notes.json",
	"hand-checked-gtabase.json",
	"hand-checked-gtadb.json",
	"hand-checked-vice-city.json",
	"leonidapedia.json",
	"fandom.json",
	"gta-atlas.json",
	"leonidapedia-models.json",
}

// Reference is the bundled data that does not change while the server runs.
type Reference struct {
	Schema       Schema
	Progression  json.RawMessage
	MapProviders json.RawMessage
	Workshops    json.RawMessage
	Layers       []vehicle.Layer
}

// Catalog is the document the website loads.
type Catalog struct {
	Schema
	Progression  json.RawMessage   `json:"progression"`
	MapProviders json.RawMessage   `json:"mapProviders"`
	Workshops    json.RawMessage   `json:"workshops"`
	Sources      []vehicle.Source  `json:"sources"`
	Vehicles     []vehicle.Vehicle `json:"vehicles"`
}

// LoadReference reads and validates the bundled data.
func LoadReference(files fs.FS) (Reference, error) {
	var reference Reference
	documents := map[string]any{
		"fields.json":             &reference.Schema.Fields,
		"modification-types.json": &reference.Schema.ModificationTypes,
		"progression.json":        &reference.Progression,
		"map-providers.json":      &reference.MapProviders,
		"workshops.json":          &reference.Workshops,
	}
	for name, target := range documents {
		if err := readJSON(files, name, target); err != nil {
			return Reference{}, err
		}
	}

	names, err := fs.Glob(files, "sources/*.json")
	if err != nil {
		return Reference{}, err
	}
	for _, name := range names {
		if !slices.Contains(bundledOrder, path.Base(name)) {
			return Reference{}, fmt.Errorf("%s: add this source to bundledOrder", name)
		}
	}
	for _, base := range bundledOrder {
		var layer vehicle.Layer
		name := path.Join("sources", base)
		if err := readJSON(files, name, &layer); errors.Is(err, fs.ErrNotExist) {
			continue
		} else if err != nil {
			return Reference{}, err
		}
		if err := reference.Schema.ValidateLayer(layer); err != nil {
			return Reference{}, fmt.Errorf("%s: %w", name, err)
		}
		reference.Layers = append(reference.Layers, layer)
	}
	return reference, nil
}

func readJSON(files fs.FS, name string, target any) error {
	content, err := fs.ReadFile(files, name)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(content, target); err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	return nil
}

// Build merges layers in priority order: the first layer to provide a value
// wins, and every other value is kept as an observation.
func (r Reference) Build(overrides ...vehicle.Layer) Catalog {
	layers := slices.Concat(overrides, r.Layers)
	merged := newMerger(layers)

	sources := []vehicle.Source{}
	for _, layer := range layers {
		if !slices.ContainsFunc(sources, func(s vehicle.Source) bool { return s.ID == layer.Source.ID }) {
			sources = append(sources, layer.Source)
		}
		for _, record := range layer.Vehicles {
			merged.add(layer, record)
		}
	}
	return Catalog{
		Schema:       r.Schema,
		Progression:  r.Progression,
		MapProviders: r.MapProviders,
		Workshops:    r.Workshops,
		Sources:      sources,
		Vehicles:     merged.finish(),
	}
}

type merger struct {
	resolver resolver
	vehicles map[string]*vehicle.Vehicle
}

func newMerger(layers []vehicle.Layer) *merger {
	return &merger{resolver: newResolver(layers), vehicles: map[string]*vehicle.Vehicle{}}
}

func (m *merger) add(layer vehicle.Layer, record vehicle.Record) {
	key := m.resolver.resolve(record.Name)
	target, exists := m.vehicles[key]
	if !exists && layer.Supplement {
		return
	}
	if !exists {
		target = &vehicle.Vehicle{
			ID:            strings.ReplaceAll(key, " ", "-"),
			Name:          record.Name,
			Attributes:    map[string]any{},
			Observations:  map[string][]vehicle.Observation{},
			Conflicts:     []string{},
			Upgraded:      map[string]float64{},
			Modifications: map[string]vehicle.SourcedModification{},
			Spawns:        []vehicle.SourcedSpawn{},
			MapLinks:      []vehicle.MapLink{},
		}
		m.vehicles[key] = target
	}
	if target.Photo == "" {
		target.Photo = record.Photo
	}

	checkedOn := record.CheckedOn
	if checkedOn == "" {
		checkedOn = layer.CheckedOn
	}
	for attribute, value := range record.Attributes {
		if _, known := target.Attributes[attribute]; !known {
			target.Attributes[attribute] = value
		} else if target.Attributes[attribute] != value && !slices.Contains(target.Conflicts, attribute) {
			target.Conflicts = append(target.Conflicts, attribute)
		}
		target.Observations[attribute] = append(target.Observations[attribute], vehicle.Observation{
			Value: value, SourceID: layer.Source.ID, URL: record.URL, CheckedOn: checkedOn,
		})
	}
	for stat, value := range record.Upgraded {
		if _, known := target.Upgraded[stat]; !known {
			target.Upgraded[stat] = value
		}
	}
	for kind, modification := range record.Modifications {
		if _, known := target.Modifications[kind]; !known {
			target.Modifications[kind] = vehicle.SourcedModification{
				Modification: modification, SourceID: layer.Source.ID, CheckedOn: checkedOn,
			}
		}
	}
	for _, spawn := range record.Spawns {
		sourced := vehicle.SourcedSpawn{Spawn: spawn, SourceID: layer.Source.ID}
		if !slices.Contains(target.Spawns, sourced) {
			target.Spawns = append(target.Spawns, sourced)
		}
	}
	for _, link := range record.MapLinks {
		if !slices.Contains(target.MapLinks, link) {
			target.MapLinks = append(target.MapLinks, link)
		}
	}
}

func (m *merger) finish() []vehicle.Vehicle {
	vehicles := make([]vehicle.Vehicle, 0, len(m.vehicles))
	for _, merged := range m.vehicles {
		slices.Sort(merged.Conflicts)
		vehicles = append(vehicles, *merged)
	}
	slices.SortFunc(vehicles, func(a, b vehicle.Vehicle) int {
		return strings.Compare(a.Name+a.ID, b.Name+b.ID)
	})
	return vehicles
}

// resolver maps the names used by different sources to one key. A name without
// a model year matches a dated one only when exactly one dated name exists and
// no source lists both, because "Coquette" and "Coquette '64" are different cars.
type resolver struct {
	datedKeys map[string][]string
	distinct  map[string]bool
}

func newResolver(layers []vehicle.Layer) resolver {
	r := resolver{datedKeys: map[string][]string{}, distinct: map[string]bool{}}
	for _, layer := range layers {
		undated := map[string]bool{}
		dated := map[string]bool{}
		for _, record := range layer.Vehicles {
			yearless, hasYear := vehicle.YearlessKey(record.Name)
			if !hasYear {
				undated[yearless] = true
				continue
			}
			dated[yearless] = true
			key := vehicle.MatchKey(record.Name)
			if !slices.Contains(r.datedKeys[yearless], key) {
				r.datedKeys[yearless] = append(r.datedKeys[yearless], key)
			}
		}
		for name := range undated {
			if dated[name] {
				r.distinct[name] = true
			}
		}
	}
	return r
}

func (r resolver) resolve(name string) string {
	key := vehicle.MatchKey(name)
	if candidates := r.datedKeys[key]; len(candidates) == 1 && !r.distinct[key] {
		return candidates[0]
	}
	return key
}
