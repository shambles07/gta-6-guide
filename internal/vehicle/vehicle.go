// Package vehicle defines the data model shared by every vehicle source.
package vehicle

// Source identifies where a set of facts came from.
type Source struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	URL     string `json:"url,omitempty"`
	Licence string `json:"licence,omitempty"`
}

// Layer is one source's view of the vehicle list. Layers are merged by
// priority to build the catalog.
type Layer struct {
	Source    Source `json:"source"`
	CheckedOn string `json:"checkedOn"`
	// Supplement layers add facts to vehicles that earlier layers list, and
	// never add vehicles. Use it for sources whose names are less reliable.
	Supplement bool     `json:"supplement,omitempty"`
	Vehicles   []Record `json:"vehicles"`
}

// Record holds what one source says about one vehicle.
type Record struct {
	Name          string                  `json:"name"`
	URL           string                  `json:"url,omitempty"`
	Photo         string                  `json:"photo,omitempty"`
	CheckedOn     string                  `json:"checkedOn,omitempty"`
	Attributes    map[string]any          `json:"attributes,omitempty"`
	Upgraded      map[string]float64      `json:"upgraded,omitempty"`
	Modifications map[string]Modification `json:"modifications,omitempty"`
	Spawns        []Spawn                 `json:"spawns,omitempty"`
	MapLinks      []MapLink               `json:"mapLinks,omitempty"`
}

// Modification records whether a vehicle accepts a modification type. When
// several parts fit, Options counts them, and Price and MaxPrice are the
// cheapest and dearest.
type Modification struct {
	Supported bool               `json:"supported"`
	Options   int                `json:"options,omitempty"`
	Price     *float64           `json:"price,omitempty"`
	MaxPrice  *float64           `json:"maxPrice,omitempty"`
	Parts     []Part             `json:"parts,omitempty"`
	Shop      string             `json:"shop,omitempty"`
	Upgraded  map[string]float64 `json:"upgraded,omitempty"`
}

// Part is one part that fits the vehicle.
type Part struct {
	Name  string   `json:"name"`
	Price *float64 `json:"price,omitempty"`
}

// Spawn describes somewhere the vehicle has been found.
type Spawn struct {
	Area   string `json:"area"`
	Detail string `json:"detail,omitempty"`
}

// MapLink points to a marker on an external map.
type MapLink struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

// Observation is a single sourced value for one attribute.
type Observation struct {
	Value     any    `json:"value"`
	SourceID  string `json:"sourceId"`
	URL       string `json:"url,omitempty"`
	CheckedOn string `json:"checkedOn"`
}

// SourcedModification is a modification with its origin.
type SourcedModification struct {
	Modification
	SourceID  string `json:"sourceId"`
	CheckedOn string `json:"checkedOn"`
}

// SourcedSpawn is a spawn location with its origin.
type SourcedSpawn struct {
	Spawn
	SourceID string `json:"sourceId"`
}

// Vehicle is the merged result of every layer that mentions it.
type Vehicle struct {
	ID            string                         `json:"id"`
	Name          string                         `json:"name"`
	Photo         string                         `json:"photo,omitempty"`
	Attributes    map[string]any                 `json:"attributes"`
	Observations  map[string][]Observation       `json:"observations"`
	Conflicts     []string                       `json:"conflicts"`
	Upgraded      map[string]float64             `json:"upgraded"`
	Modifications map[string]SourcedModification `json:"modifications"`
	Spawns        []SourcedSpawn                 `json:"spawns"`
	MapLinks      []MapLink                      `json:"mapLinks"`
}
