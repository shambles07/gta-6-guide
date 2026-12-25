package importer

import (
	"encoding/binary"
	"testing"
)

func glb(document string) []byte {
	content := make([]byte, glbHeaderSize, glbHeaderSize+len(document))
	copy(content, glbMagic)
	binary.LittleEndian.PutUint32(content[12:16], uint32(len(document)))
	return append(content, document...)
}

func TestModelNodesRevealSeatsAndDoors(t *testing.T) {
	nodes, err := parseModelNodes(glb(`{"nodes": [
		{"name": "seat_dside_f"}, {"name": "seat_pside_f"}, {"name": "seat_dside_f"}, {"name": "seat_dside_f_back"},
		{"name": "door_dside_f"}, {"name": "door_pside_f"}, {"name": "door_dside_f_handle"}, {}
	]}`))
	if err != nil {
		t.Fatal(err)
	}
	if got := countParts(nodes); got != (modelParts{seats: 2, doors: 2}) {
		t.Errorf("got %+v", got)
	}
	for _, broken := range [][]byte{nil, []byte("<html>not a model at all"), glb(`{"nodes": []}`)[:25]} {
		if _, err := parseModelNodes(broken); err == nil {
			t.Errorf("%q should be rejected", broken)
		}
	}
}

func TestModelRecordsSkipUnreliableSeats(t *testing.T) {
	vehicles := []pediaVehicle{
		{ID: "bison", Name: "Bravado Bison", Class: "Pickups"},
		{ID: "bison-gold", Name: "Golden Bison", Class: "Ultra-Luxe", Standout: true},
		{ID: "speedo", Name: "Vapid Speedo", Class: "Vans"},
		{ID: "dump", Name: "Dump", Class: "Industrial Vehicles"},
	}
	bison := pediaModel{Asset: "bison", Picture: "https://example.com/bison.webp", Size: [3]float64{2.62, 1.848, 5.636}}
	models := map[string]pediaModel{"bison": bison, "bison-gold": bison, "speedo": {Asset: "speedo"}}
	records := modelRecords(vehicles, models, map[string]modelParts{"bison": {4, 4}, "speedo": {6, 4}})
	if len(records) != 3 {
		t.Fatalf("a vehicle without a model should be left out: %+v", records)
	}
	for _, record := range records[:2] {
		if record.Photo != bison.Picture || record.Attributes["seats"] != 4.0 || record.Attributes["lengthMetres"] != 5.64 {
			t.Errorf("unexpected record: %+v", record)
		}
	}
	van := records[2].Attributes
	if _, guessed := van["seats"]; guessed || van["doors"] != 4.0 {
		t.Errorf("a van's seat markers are not reliable: %v", van)
	}
}
