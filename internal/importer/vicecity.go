package importer

import (
	"context"
	"errors"
	"net/url"
	"strings"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	viceCityAPI      = "https://vice-city.app/api/v1"
	viceCityPageSize = "200"
	viceCityMaxPages = 50
)

type viceCityPage struct {
	Data []struct {
		Name       string             `json:"name"`
		URL        string             `json:"url"`
		Attributes viceCityAttributes `json:"attributes"`
	} `json:"data"`
	Links struct {
		NextCursor string `json:"next_cursor"`
	} `json:"links"`
	Meta struct {
		ShortCards string `json:"short_cards"`
	} `json:"meta"`
}

type viceCityAttributes struct {
	Manufacturer string `json:"manufacturer"`
	Class        any    `json:"class"`
	Inspiration  any    `json:"inspiration"`
	Era          string `json:"era"`
	Drivetrain   string `json:"drivetrain"`
	Specialist   string `json:"specialist"`
	Security     string `json:"security"`
	Electric     *bool  `json:"electric"`
	// Pointers keep an unknown (null) rating apart from a rating of zero.
	Stats      map[string]*float64 `json:"stats"`
	SpawnAreas []string            `json:"spawn_areas"`

	ModelYear       *float64 `json:"model_year"`
	Seats           *float64 `json:"seats"`
	Doors           *float64 `json:"doors"`
	Gears           *float64 `json:"gears"`
	MassKg          *float64 `json:"mass_kg"`
	RegistrationFee *float64 `json:"registration_fee"`
	SellValue       *float64 `json:"sell_value"`
	GellhornLap     *float64 `json:"gellhorn_lap_seconds"`

	// Standout vehicles use different names for the same facts.
	Brand            string   `json:"brand"`
	RealWorld        any      `json:"real_world"`
	Set              string   `json:"set"`
	Area             string   `json:"area"`
	SpeedRating      *float64 `json:"speed_rating"`
	AsphaltRating    *float64 `json:"asphalt_rating"`
	OffRoadRating    *float64 `json:"offroad_rating"`
	RegistrationCost *float64 `json:"registration_cost"`
	ResaleValue      *float64 `json:"resale_value"`
}

// ViceCity downloads full vehicle entries. It needs a Developer key, because
// the free plan leaves out every attribute.
func ViceCity(ctx context.Context, key string) (vehicle.Layer, error) {
	layer := vehicle.Layer{
		Source: vehicle.Source{
			ID: "vice-city", Name: "vice-city.app",
			URL: "https://vice-city.app", Licence: "Data: vice-city.app",
		},
		CheckedOn: today(),
	}
	seen := map[string]bool{}
	for _, collection := range []string{"vehicles", "standout-vehicles"} {
		records, err := viceCityCollection(ctx, key, collection)
		if err != nil {
			return vehicle.Layer{}, err
		}
		for _, record := range records {
			if match := vehicle.MatchKey(record.Name); !seen[match] {
				seen[match] = true
				layer.Vehicles = append(layer.Vehicles, record)
			}
		}
	}
	return layer, nil
}

func viceCityCollection(ctx context.Context, key, collection string) ([]vehicle.Record, error) {
	records := []vehicle.Record{}
	cursor := ""
	for range viceCityMaxPages {
		query := url.Values{"lang": {"en"}, "limit": {viceCityPageSize}}
		if cursor != "" {
			query.Set("cursor", cursor)
		}
		var page viceCityPage
		address := viceCityAPI + "/" + collection + "?" + query.Encode()
		if err := getJSON(ctx, address, map[string]string{"x-api-key": key}, &page); err != nil {
			return nil, err
		}
		if page.Meta.ShortCards != "" {
			return nil, errors.New("this key only returns names; vehicle details need a vice-city.app Developer key")
		}
		for _, entry := range page.Data {
			records = append(records, viceCityRecord(entry.Name, entry.URL, entry.Attributes))
		}
		cursor = page.Links.NextCursor
		if cursor == "" {
			return records, nil
		}
	}
	return nil, errors.New("vice-city.app returned more pages than expected")
}

func viceCityRecord(name, address string, from viceCityAttributes) vehicle.Record {
	attributes := map[string]any{}
	setText := func(key string, values ...string) {
		for _, value := range values {
			if value != "" {
				attributes[key] = value
				return
			}
		}
	}
	setNumber := func(key string, values ...*float64) {
		for _, value := range values {
			if value != nil {
				attributes[key] = *value
				return
			}
		}
	}

	setText("manufacturer", from.Manufacturer, from.Brand)
	setText("class", className(englishText(from.Class)))
	setText("basedOn", englishText(from.Inspiration), englishText(from.RealWorld))
	setText("era", from.Era)
	setText("standoutSet", from.Set)
	setText("specialist", from.Specialist)
	if drivetrain := strings.ToUpper(from.Drivetrain); drivetrain == "RWD" || drivetrain == "FWD" || drivetrain == "AWD" {
		attributes["drivetrain"] = drivetrain
	}
	setText("entry", entryMethod(from.Security))
	if from.Electric != nil {
		attributes["electric"] = *from.Electric
	}
	setNumber("modelYear", from.ModelYear)
	setNumber("seats", from.Seats)
	setNumber("doors", from.Doors)
	setNumber("gears", from.Gears)
	setNumber("massKg", from.MassKg)
	setNumber("registrationFee", from.RegistrationFee, from.RegistrationCost)
	setNumber("sellValue", from.SellValue, from.ResaleValue)
	setNumber("gellhornLapSeconds", from.GellhornLap)
	setNumber("speed", from.Stats["speed"], from.SpeedRating)
	setNumber("acceleration", from.Stats["acceleration"])
	setNumber("handling", from.Stats["handling"], from.AsphaltRating)
	setNumber("offRoad", from.Stats["off_road"], from.OffRoadRating)
	setNumber("strength", from.Stats["strength"])

	record := vehicle.Record{Name: name, URL: address, Attributes: attributes}
	areas := from.SpawnAreas
	if from.Area != "" {
		areas = append(areas, from.Area)
	}
	for _, area := range areas {
		if area != "" {
			record.Spawns = append(record.Spawns, vehicle.Spawn{Area: area})
		}
	}
	return record
}

// englishText reads a field that is either plain or translated text.
func englishText(value any) string {
	switch text := value.(type) {
	case string:
		return text
	case map[string]any:
		english, _ := text["en"].(string)
		return english
	}
	return ""
}

// className aligns vice-city.app's class names with the in-game ones.
func className(name string) string {
	switch strings.ToLower(name) {
	case "supercars", "supercar", "super cars":
		return "Super"
	case "muscle cars":
		return "Muscle"
	case "sports cars":
		return "Sports"
	case "suv":
		return "SUVs"
	case "pickup trucks":
		return "Pickups"
	case "off-road vehicles", "off-roads":
		return "Off-Road"
	}
	return name
}

// entryMethod reads the published security label. The label does not name the
// tracker, so trackers stay unknown rather than being guessed.
func entryMethod(security string) string {
	switch {
	case strings.Contains(security, "May Need Key Cloner"):
		return "May be keyless"
	case strings.Contains(security, "Key Cloner"):
		return "Keyless"
	}
	return ""
}
