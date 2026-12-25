package importer

import (
	"archive/zip"
	"bufio"
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	pediaCatalog = "https://leonidapedia.wiki/downloads/index.json"
	pediaPage    = "https://leonidapedia.wiki/downloads/game-data"

	// Shop transactions are only known by their hashes. These two were
	// identified by comparing every vehicle with independently published prices:
	// registration matched 56 of 56 and sale matched 54 of 58.
	registerTransaction = "0xF84593A4"
	saleTransaction     = "0xF6F67907"
	// Published sell values include this bonus, which the game data applies to
	// every vehicle sale under a condition that is not decoded yet.
	saleBonus = 1.1

	// The share of drive sent to the front wheels, identified by comparing it
	// with published drive types: 160 of 169 agree.
	frontDriveShare = "0x241B25DE"

	spawnAreasPerVehicle = 8
	maxLineSize          = 32 << 20
)

var pediaRatings = map[string]string{
	"Speed": "speed", "Acceleration": "acceleration", "Asphalt Handling": "handling",
	"Off-Road Handling": "offRoad", "Strength": "strength",
}

var (
	securityPhrase = regexp.MustCompile(`(?i)\b(advanced|modern) security\b`)
	foundPlace     = regexp.MustCompile(`^(?i:found|discovered)\s.*\b(?:in|at|near|on|by|of) (?:a |the )?([A-Z][\w'.]*(?: [A-Z][\w'.]*)*)\b[^A-Z]*$`)
)

type pediaVehicle struct {
	ID          string             `json:"id"`
	Name        string             `json:"name"`
	Description string             `json:"description"`
	Class       string             `json:"class"`
	Standout    bool               `json:"standout"`
	How         string             `json:"how"`
	Where       string             `json:"where"`
	Ratings     map[string]float64 `json:"ratings"`
}

type pediaHandling struct {
	Handling   string   `json:"handling"`
	CatalogIDs []string `json:"catalog_ids"`
	Summary    struct {
		Mass     *float64 `json:"mass_kg"`
		Gears    *float64 `json:"gears_forward"`
		LimitMph *float64 `json:"gearbox_max_speed_mph"`
		Fuel     *float64 `json:"fuel_tank_l"`
		Electric *bool    `json:"electric"`
		Power    *struct {
			Horsepower float64 `json:"hp"`
			RPM        float64 `json:"at_rpm"`
		} `json:"derived_peak_power"`
		Torque       *float64  `json:"engine_torque_multiplier"`
		BrakeForce   *float64  `json:"brake_force"`
		Handbrake    *float64  `json:"handbrake_force"`
		SteeringLock *float64  `json:"steering_lock_rad"`
		GearRatios   []float64 `json:"gear_ratios"`
	} `json:"summary"`
	Effective map[string]json.RawMessage `json:"effective"`
}

type pediaShopItem struct {
	Name         string             `json:"name"`
	Group        string             `json:"group"`
	BuyPrice     *float64           `json:"buy_price_cash"`
	Transactions []pediaTransaction `json:"transactions"`
	Sell         []pediaTransaction `json:"sell"`
}

type pediaTransaction struct {
	Transaction string `json:"transaction"`
	Cost        *struct {
		Cash float64 `json:"cash"`
	} `json:"cost"`
}

type pediaSpawns struct {
	Model   string            `json:"model"`
	Entries []pediaSpawnEntry `json:"entries"`
}

type pediaSpawnEntry struct {
	Near   string   `json:"near"`
	County string   `json:"county"`
	Share  float64  `json:"share_in_set"`
	Weight *float64 `json:"set_weight"`
}

func (e pediaSpawnEntry) weight() float64 {
	if e.Weight == nil {
		return 1
	}
	return *e.Weight
}

// pediaData is the part of the downloads that the guide uses.
type pediaData struct {
	vehicles []pediaVehicle
	handling []pediaHandling
	parts    []modPart
	prices   []pediaShopItem
	spawns   []pediaSpawns
	models   []string
}

// LeonidaPedia builds a layer from values that LeonidaPedia decoded from the
// game's own files.
func LeonidaPedia(ctx context.Context) (vehicle.Layer, error) {
	downloaded, err := downloadPedia(ctx)
	if err != nil {
		return vehicle.Layer{}, err
	}
	records := pediaRecords(downloaded)
	if len(records) == 0 {
		return vehicle.Layer{}, errors.New("no vehicles found in the LeonidaPedia data")
	}
	return vehicle.Layer{
		Source: vehicle.Source{
			ID: "leonidapedia", Name: "Game files, decoded by LeonidaPedia", URL: pediaPage,
		},
		CheckedOn: today(),
		Vehicles:  records,
	}, nil
}

func downloadPedia(ctx context.Context) (pediaData, error) {
	archives, err := openArchives(ctx, "data-vehicles", "data-shops", "data-peds-and-spawns", "data-models-manifest")
	if err != nil {
		return pediaData{}, err
	}

	var result pediaData
	err = errors.Join(
		readLines(archives["data-vehicles"], "menu_vehicles.jsonl", &result.vehicles),
		readLines(archives["data-vehicles"], "handling.jsonl", &result.handling),
		readLines(archives["data-vehicles"], "vehicle_mods.jsonl", &result.parts),
		readLines(archives["data-shops"], "shop_items.jsonl", &result.prices),
		readLines(archives["data-peds-and-spawns"], "vehicle_spawn_zones.jsonl", &result.spawns),
	)
	if err != nil {
		return pediaData{}, err
	}
	err = eachLine(archives["data-models-manifest"], "model_kinds.tsv", func(line []byte) error {
		if columns := bytes.SplitN(line, []byte{'\t'}, 3); len(columns) == 3 {
			result.models = append(result.models, strings.ToLower(string(columns[1])))
		}
		return nil
	})
	return result, err
}

// openArchives downloads the named archives from LeonidaPedia's index.
func openArchives(ctx context.Context, ids ...string) (map[string]*zip.Reader, error) {
	var catalog struct {
		Items []pediaDownload `json:"items"`
	}
	if err := getJSON(ctx, pediaCatalog, nil, &catalog); err != nil {
		return nil, err
	}
	archives := map[string]*zip.Reader{}
	for _, id := range ids {
		index := slices.IndexFunc(catalog.Items, func(d pediaDownload) bool { return d.ID == id })
		if index < 0 {
			return nil, fmt.Errorf("LeonidaPedia no longer lists %q", id)
		}
		archive, err := catalog.Items[index].open(ctx)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", id, err)
		}
		archives[id] = archive
	}
	return archives, nil
}

type pediaDownload struct {
	ID     string `json:"id"`
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
}

func (d pediaDownload) open(ctx context.Context) (*zip.Reader, error) {
	content, err := getBytes(ctx, d.URL, nil)
	if err != nil {
		return nil, err
	}
	if sum := sha256.Sum256(content); hex.EncodeToString(sum[:]) != d.SHA256 {
		return nil, errors.New("the download does not match its published checksum")
	}
	return zip.NewReader(bytes.NewReader(content), int64(len(content)))
}

func readLines[T any](archive *zip.Reader, name string, target *[]T) error {
	return eachLine(archive, name, func(line []byte) error {
		var value T
		if err := json.Unmarshal(line, &value); err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		*target = append(*target, value)
		return nil
	})
}

func eachLine(archive *zip.Reader, name string, handle func([]byte) error) error {
	file, err := archive.Open(name)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	scanner := bufio.NewScanner(io.Reader(file))
	scanner.Buffer(nil, maxLineSize)
	for scanner.Scan() {
		if err := handle(scanner.Bytes()); err != nil {
			return err
		}
	}
	return scanner.Err()
}

func pediaRecords(source pediaData) []vehicle.Record {
	handlingByID := map[string]pediaHandling{}
	names := []string{}
	for _, handling := range source.handling {
		names = append(names, strings.ToLower(handling.Handling))
		for _, id := range handling.CatalogIDs {
			handlingByID[id] = handling
		}
	}
	spawnsByModel := map[string]pediaSpawns{}
	for _, spawns := range source.spawns {
		spawnsByModel[strings.ToLower(spawns.Model)] = spawns
	}
	fitted := fitParts(source.parts, names, partWords(source.models, names))
	traced := fullyTracedTypes(source.parts, fitted)

	// Standouts are special versions of a base vehicle and share its handling.
	baseByHandling := map[string]pediaVehicle{}
	for _, item := range source.vehicles {
		if !item.Standout {
			baseByHandling[handlingByID[item.ID].Handling] = item
		}
	}

	records := make([]vehicle.Record, 0, len(source.vehicles))
	for _, item := range source.vehicles {
		handling := handlingByID[item.ID]
		record := vehicle.Record{
			Name:       trailingYear(item.Name),
			URL:        pediaPage,
			Attributes: handling.attributes(),
		}
		for rating, key := range pediaRatings {
			if value, rated := item.Ratings[rating]; rated {
				record.Attributes[key] = roundTo(value, 1)
			}
		}
		if item.Standout {
			record.Attributes["standoutSet"] = item.Class
			if place := cmp.Or(item.Where, item.How); place != "" {
				record.Attributes["acquisition"] = capitalise(place)
			}
			if item.How == "found" {
				record.Spawns = foundSpawn(item.Where)
			}
			if base, known := baseByHandling[handling.Handling]; known && handling.Handling != "" {
				record.Attributes["class"] = vehicleClass(base, handling)
				record.Attributes["baseVehicle"] = trailingYear(base.Name)
			}
		} else {
			model := strings.ToLower(handling.Handling)
			record.Attributes["class"] = vehicleClass(item, handling)
			record.Attributes["security"] = securityLevel(item.Description)
			record.Spawns = spawnsByModel[model].likeliestAreas()
			if county := spawnsByModel[model].likeliestCounty(); county != "" {
				record.Attributes["county"] = county
			}
			record.Modifications = modifications(fitted[model], traced)
			addPrices(record.Attributes, item.Name, source.prices)
		}
		if _, year, dated := strings.Cut(record.Name, " '"); dated {
			var short float64
			if _, err := fmt.Sscan(year, &short); err == nil {
				record.Attributes["modelYear"] = fullYear(short)
			}
		}
		records = append(records, record)
	}
	return records
}

func (h pediaHandling) attributes() map[string]any {
	attributes := map[string]any{}
	set := func(key string, value *float64, digits int) {
		if value != nil && *value > 0 {
			attributes[key] = roundTo(*value, digits)
		}
	}
	set("massKg", h.Summary.Mass, 0)
	set("gears", h.Summary.Gears, 0)
	set("fuelTankLitres", h.Summary.Fuel, 0)
	set("gearLimitMph", h.Summary.LimitMph, 0)
	set("brakeForce", h.Summary.BrakeForce, 2)
	set("handbrakeForce", h.Summary.Handbrake, 2)
	if h.Summary.Power != nil {
		set("peakPowerHp", &h.Summary.Power.Horsepower, 0)
		set("peakPowerRpm", &h.Summary.Power.RPM, 0)
		set("peakTorqueNm", h.Summary.Torque, 0)
	}
	if h.Summary.SteeringLock != nil {
		degrees := *h.Summary.SteeringLock * 180 / math.Pi
		set("steeringLockDegrees", &degrees, 0)
	}
	if h.Summary.Electric != nil {
		attributes["electric"] = *h.Summary.Electric
	}
	if ratios := forwardRatios(h.Summary.GearRatios); ratios != "" {
		attributes["gearRatios"] = ratios
	}

	var wheels map[string]any
	if err := json.Unmarshal(h.Effective["WheelsHandlingData"], &wheels); err == nil {
		if front, known := wheels[frontDriveShare].(float64); known {
			attributes["drivetrain"] = drivetrain(front)
		}
	}
	return attributes
}

// forwardRatios lists the forward gears. The game stores reverse first.
func forwardRatios(ratios []float64) string {
	forward := []string{}
	for _, ratio := range ratios {
		if ratio > 0 {
			forward = append(forward, strconv.FormatFloat(ratio, 'f', 2, 64))
		}
	}
	return strings.Join(forward, " / ")
}

func drivetrain(frontShare float64) string {
	switch {
	case frontShare <= 0:
		return "RWD"
	case frontShare >= 1:
		return "FWD"
	default:
		return "AWD"
	}
}

// vehicleClass uses the same class names as the wiki import. The game groups
// bicycles with motorcycles, but they have no engine and cannot be sold.
func vehicleClass(item pediaVehicle, handling pediaHandling) string {
	if item.Class == "Bikes" {
		fuel, electric := handling.Summary.Fuel, handling.Summary.Electric
		if fuel != nil && *fuel == 0 && (electric == nil || !*electric) {
			return "Cycles"
		}
	}
	if class, known := fandomClasses[item.Class]; known {
		return class
	}
	return item.Class
}

// securityLevel reads the wording that the game uses in vehicle descriptions.
func securityLevel(description string) string {
	match := securityPhrase.FindStringSubmatch(description)
	switch {
	case match == nil:
		return "Basic"
	case strings.EqualFold(match[1], "advanced"):
		return "Advanced"
	default:
		return "Modern"
	}
}

// addPrices finds the shop entry, which leaves out the manufacturer: the menu's
// "'95 Grotti Cheetah" is sold as "'95 Cheetah".
func addPrices(attributes map[string]any, name string, items []pediaShopItem) {
	year, model := splitYear(name)
	for _, item := range items {
		itemYear, itemModel := splitYear(item.Name)
		maker, found := strings.CutSuffix(model, " "+itemModel)
		if item.Group != "VEHICLE" || !found || itemYear != year || strings.Count(maker, " ") > 1 {
			continue
		}
		attributes["manufacturer"] = maker
		if item.BuyPrice != nil {
			attributes["listPrice"] = *item.BuyPrice
		}
		if fee, known := transactionCash(item.Transactions, registerTransaction); known {
			attributes["registrationFee"] = fee
		}
		if sale, known := transactionCash(item.Sell, saleTransaction); known {
			attributes["baseSellValue"] = sale
			attributes["sellValue"] = math.Round(sale * saleBonus)
		}
		return
	}
}

func transactionCash(transactions []pediaTransaction, kind string) (float64, bool) {
	for _, transaction := range transactions {
		if transaction.Transaction == kind && transaction.Cost != nil && transaction.Cost.Cash > 0 {
			return transaction.Cost.Cash, true
		}
	}
	return 0, false
}

func splitYear(name string) (year, model string) {
	if match := leadingYear.FindStringSubmatch(name); match != nil {
		return match[1], match[2]
	}
	return "", name
}

// trailingYear writes "'95 Grotti Cheetah" as "Grotti Cheetah '95" so that lists
// sort by manufacturer.
func trailingYear(name string) string {
	if year, model := splitYear(name); year != "" {
		return model + " '" + year
	}
	return name
}

// likeliestAreas lists the areas where traffic should include the vehicle most.
func (s pediaSpawns) likeliestAreas() []vehicle.Spawn {
	areas := map[string]float64{}
	for _, entry := range s.Entries {
		areas[entry.Near] += entry.Share * entry.weight()
	}
	ranked := rankedKeys(areas)
	spawns := []vehicle.Spawn{}
	for _, area := range ranked[:min(len(ranked), spawnAreasPerVehicle)] {
		spawns = append(spawns, vehicle.Spawn{Area: area})
	}
	return spawns
}

func (s pediaSpawns) likeliestCounty() string {
	counties := map[string]float64{}
	for _, entry := range s.Entries {
		counties[entry.County] += entry.Share * entry.weight()
	}
	if ranked := rankedKeys(counties); len(ranked) > 0 {
		return ranked[0]
	}
	return ""
}

// rankedKeys sorts the named entries from the highest score to the lowest.
func rankedKeys(scores map[string]float64) []string {
	keys := []string{}
	for key := range scores {
		if key != "" {
			keys = append(keys, key)
		}
	}
	slices.SortFunc(keys, func(a, b string) int {
		return cmp.Or(cmp.Compare(scores[b], scores[a]), strings.Compare(a, b))
	})
	return keys
}

// foundSpawn turns "Found in a garage in La Perle" into a spawn in La Perle.
func foundSpawn(where string) []vehicle.Spawn {
	match := foundPlace.FindStringSubmatch(where)
	if match == nil {
		return nil
	}
	return []vehicle.Spawn{{Area: match[1], Detail: capitalise(where)}}
}

func capitalise(text string) string {
	return strings.ToUpper(text[:1]) + text[1:]
}

func roundTo(value float64, digits int) float64 {
	scale := math.Pow10(digits)
	return math.Round(value*scale) / scale
}
