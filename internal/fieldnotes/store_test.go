package fieldnotes

import (
	"testing"
	"time"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

func TestLayerPrefersNewestNoteAndKeepsOlderFacts(t *testing.T) {
	store, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	older := vehicle.Record{Name: "Bison", Attributes: map[string]any{"sellValue": 100.0, "tracker": "None"}}
	newer := vehicle.Record{Name: "Bison", Attributes: map[string]any{"sellValue": 200.0}}
	for _, record := range []vehicle.Record{older, newer} {
		if _, err := store.Add(Note{Record: record}); err != nil {
			t.Fatal(err)
		}
		time.Sleep(time.Millisecond) // Give each note its own timestamp.
	}

	vehicles := store.Layer().Vehicles
	if len(vehicles) != 1 {
		t.Fatalf("got %d vehicles, want 1", len(vehicles))
	}
	attributes := vehicles[0].Attributes
	if attributes["sellValue"] != 200.0 || attributes["tracker"] != "None" {
		t.Errorf("unexpected attributes: %v", attributes)
	}
}
