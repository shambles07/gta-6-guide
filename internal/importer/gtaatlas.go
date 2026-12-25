package importer

import (
	"context"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	atlasData  = "https://atlasgta.com/data/vehicles.json"
	atlasPages = "https://atlasgta.com/vehicles/"
)

type atlasVehicle struct {
	Slug         string   `json:"slug"`
	Name         string   `json:"name"`
	Confidence   string   `json:"confidence"`
	LastVerified string   `json:"last_verified"`
	BasedOn      string   `json:"real_counterpart"`
	Era          string   `json:"era"`
	Seats        *float64 `json:"seats"`
	SellValue    *float64 `json:"sell_value"`
	RegisterCost *float64 `json:"register_cost"`
	Stats        struct {
		Speed        *float64 `json:"speed_rating"`
		Acceleration *float64 `json:"acceleration"`
		Traction     *float64 `json:"traction"`
		OffRoad      *float64 `json:"off_road_handling"`
		Strength     *float64 `json:"strength"`
	} `json:"stats"`
}

// GTAAtlas builds a layer from GTA Atlas, which publishes its data for reuse.
func GTAAtlas(ctx context.Context) (vehicle.Layer, error) {
	var response struct {
		Rows []atlasVehicle `json:"rows"`
	}
	if err := getJSON(ctx, atlasData, nil, &response); err != nil {
		return vehicle.Layer{}, err
	}
	layer := vehicle.Layer{
		Source: vehicle.Source{
			ID: "gta-atlas", Name: "GTA Atlas", URL: "https://atlasgta.com/data/", Licence: "CC BY-SA 4.0",
		},
		CheckedOn: today(),
		// Some rows use the real car's name, such as "Audi Q7".
		Supplement: true,
	}
	seen := map[string]bool{}
	for _, row := range response.Rows {
		record := atlasRecord(row)
		key := vehicle.MatchKey(record.Name)
		if row.Confidence == "unverified" || seen[key] || len(record.Attributes) == 0 {
			continue
		}
		seen[key] = true
		layer.Vehicles = append(layer.Vehicles, record)
	}
	return layer, nil
}

func atlasRecord(row atlasVehicle) vehicle.Record {
	attributes := map[string]any{}
	for key, value := range map[string]*float64{
		"seats": row.Seats, "sellValue": row.SellValue, "registrationFee": row.RegisterCost,
		"speed": row.Stats.Speed, "acceleration": row.Stats.Acceleration, "handling": row.Stats.Traction,
		"offRoad": row.Stats.OffRoad, "strength": row.Stats.Strength,
	} {
		if value != nil {
			attributes[key] = *value
		}
	}
	for key, value := range map[string]string{"basedOn": row.BasedOn, "era": row.Era} {
		if value != "" {
			attributes[key] = value
		}
	}
	return vehicle.Record{
		Name:       trailingYear(row.Name),
		URL:        atlasPages + row.Slug + "/",
		CheckedOn:  row.LastVerified,
		Attributes: attributes,
	}
}
