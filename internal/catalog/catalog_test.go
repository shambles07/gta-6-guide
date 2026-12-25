package catalog

import (
	"strings"
	"testing"

	"github.com/shambles07/gta-6-guide/data"
	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

func layer(id string, records ...vehicle.Record) vehicle.Layer {
	return vehicle.Layer{Source: vehicle.Source{ID: id, Name: id}, CheckedOn: "2026-12-25", Vehicles: records}
}

func record(name string, attributes map[string]any) vehicle.Record {
	return vehicle.Record{Name: name, Attributes: attributes}
}

func loadBundled(t *testing.T) Reference {
	t.Helper()
	reference, err := LoadReference(data.Files)
	if err != nil {
		t.Fatal(err)
	}
	return reference
}

func TestBundledDataIsValid(t *testing.T) {
	vehicles := loadBundled(t).Build().Vehicles
	if len(vehicles) < 540 {
		t.Errorf("got %d vehicles, want at least 540", len(vehicles))
	}
	ids := map[string]bool{}
	for _, v := range vehicles {
		if ids[v.ID] {
			t.Errorf("duplicate id %q", v.ID)
		}
		ids[v.ID] = true
	}
}

func TestBuildPrefersEarlierLayersAndReportsConflicts(t *testing.T) {
	reference := Reference{Layers: []vehicle.Layer{
		layer("first", record("Grotti Cheetah '95", map[string]any{"sellValue": 100.0})),
		layer("second", record("'95 Grotti Cheetah", map[string]any{"sellValue": 200.0, "gears": 5.0})),
	}}
	vehicles := reference.Build().Vehicles
	if len(vehicles) != 1 {
		t.Fatalf("got %d vehicles, want 1", len(vehicles))
	}
	got := vehicles[0]
	if got.Attributes["sellValue"] != 100.0 || got.Attributes["gears"] != 5.0 {
		t.Errorf("unexpected attributes: %v", got.Attributes)
	}
	if len(got.Conflicts) != 1 || got.Conflicts[0] != "sellValue" {
		t.Errorf("unexpected conflicts: %v", got.Conflicts)
	}
	if len(got.Observations["sellValue"]) != 2 {
		t.Errorf("both values should be kept: %v", got.Observations["sellValue"])
	}
}

func TestUndatedNamesMatchOnlyWhenUnambiguous(t *testing.T) {
	tests := map[string]struct {
		layers []vehicle.Layer
		want   int
	}{
		"single dated name": {
			[]vehicle.Layer{layer("a", record("Infernus '96", nil)), layer("b", record("Infernus", nil))}, 1,
		},
		"several dated names": {
			[]vehicle.Layer{layer("a", record("Bison '95", nil), record("Bison '80", nil)), layer("b", record("Bison", nil))}, 3,
		},
		"source lists both": {
			[]vehicle.Layer{layer("a", record("Coquette", nil), record("Coquette '64", nil)), layer("b", record("Coquette", nil))}, 2,
		},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			if got := len(Reference{Layers: test.layers}.Build().Vehicles); got != test.want {
				t.Errorf("got %d vehicles, want %d", got, test.want)
			}
		})
	}
}

func TestValidateRecordRejectsBadValues(t *testing.T) {
	schema := loadBundled(t).Schema
	negative := -1.0
	tests := map[string]struct {
		record vehicle.Record
		want   string
	}{
		"unknown attribute":    {record("Car", map[string]any{"colour": "red"}), "unknown attribute"},
		"wrong type":           {record("Car", map[string]any{"speed": "fast"}), "must be a number"},
		"rating above ten":     {record("Car", map[string]any{"speed": 11.0}), "between 0 and 10"},
		"unknown category":     {record("Car", map[string]any{"tracker": "Maybe"}), "must be one of"},
		"missing name":         {record("", nil), "name is required"},
		"unknown modification": {vehicle.Record{Name: "Car", Modifications: map[string]vehicle.Modification{"wings": {}}}, "unknown modification"},
		"negative price":       {vehicle.Record{Name: "Car", Modifications: map[string]vehicle.Modification{"winch": {Price: &negative}}}, "cannot be negative"},
		"non-upgradable stat":  {vehicle.Record{Name: "Car", Upgraded: map[string]float64{"seats": 4}}, "not an upgradable stat"},
		"unsafe link":          {vehicle.Record{Name: "Car", MapLinks: []vehicle.MapLink{{URL: "javascript:alert(1)"}}}, "must start with https"},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			err := schema.ValidateRecord(test.record)
			if err == nil || !strings.Contains(err.Error(), test.want) {
				t.Errorf("got %v, want an error containing %q", err, test.want)
			}
		})
	}
}

func TestSupplementLayersDoNotAddVehicles(t *testing.T) {
	supplement := layer("extra", record("Vapid Riata", map[string]any{"seats": 2.0}), record("Audi Q7", nil))
	supplement.Supplement = true
	vehicles := Reference{Layers: []vehicle.Layer{layer("main", record("Vapid Riata", nil)), supplement}}.Build().Vehicles
	if len(vehicles) != 1 || vehicles[0].Attributes["seats"] != 2.0 {
		t.Errorf("want only the Riata, with its seats filled in, got %+v", vehicles)
	}
}
