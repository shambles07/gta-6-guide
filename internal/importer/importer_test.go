package importer

import (
	"testing"
)

const listPage = `==Cars==
===Supercars===
Grotti_Cheetah.png|'95 [[Grotti]] [[Cheetah Classic|Cheetah]]|link=Cheetah Classic
Principe_Alvino_V1.png|[[Alvino V1]] {{VI|sup=y}}|link=Alvino V1
===Trailers===
6010_trailercar.png|[[Trailer (car)|Car Trailer]]|link=Trailer (car)
`

func TestParseFandomList(t *testing.T) {
	entries := parseFandomList(listPage)
	if len(entries) != 2 {
		t.Fatalf("got %d entries, want 2 because trailers are skipped", len(entries))
	}
	if entries[0].page != "Cheetah Classic" || entries[0].class != "Super" {
		t.Errorf("unexpected entry: %+v", entries[0])
	}
	if entries[1].name != "Principe Alvino V1" {
		t.Errorf("the manufacturer should come from the file name, got %q", entries[1].name)
	}
}

func TestFandomRecordIgnoresOtherGames(t *testing.T) {
	text := "|game1               = O\n|game1_gears         = 6\n|game2               = VI\n|game2_gears         = 5\n|game2_mass          = 1630\n"
	record := fandomRecord(fandomEntry{name: "Grotti Cheetah '95", page: "Cheetah Classic"}, text, []string{"Grotti"})
	if record.Attributes["gears"] != 5.0 || record.Attributes["massKg"] != 1630.0 {
		t.Errorf("unexpected figures: %v", record.Attributes)
	}
	if record.Attributes["modelYear"] != 1995.0 || record.Attributes["manufacturer"] != "Grotti" {
		t.Errorf("unexpected identity: %v", record.Attributes)
	}
}

func TestViceCityRecord(t *testing.T) {
	fee, offRoad := 32750.0, 4.4
	record := viceCityRecord("Grotti '95 Cheetah", "https://vice-city.app/x", viceCityAttributes{
		Class:           map[string]any{"en": "Sports", "fr": "Sport"},
		Security:        "Advanced (Key Cloner)",
		Stats:           map[string]*float64{"off_road": &offRoad, "speed": nil},
		RegistrationFee: &fee,
		SpawnAreas:      []string{"Gloriana Key"},
	})
	want := map[string]any{"class": "Sports", "entry": "Keyless", "offRoad": offRoad, "registrationFee": fee}
	for key, value := range want {
		if record.Attributes[key] != value {
			t.Errorf("%s: got %v, want %v", key, record.Attributes[key], value)
		}
	}
	if _, guessed := record.Attributes["tracker"]; guessed {
		t.Error("the tracker is not published, so it must stay unknown")
	}
	if _, known := record.Attributes["speed"]; known {
		t.Error("a null rating must stay unknown")
	}
	if len(record.Spawns) != 1 || record.Spawns[0].Area != "Gloriana Key" {
		t.Errorf("unexpected spawns: %v", record.Spawns)
	}
}
