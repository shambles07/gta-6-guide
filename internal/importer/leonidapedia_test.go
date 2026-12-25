package importer

import (
	"encoding/json"
	"fmt"
	"testing"
)

func hashText(text string) string {
	return fmt.Sprintf("0x%08X", hasher(0).add(text).sum())
}

func shopPart(name, category, model, item string, price float64) modPart {
	return modPart{ID: item, Name: name, Category: category, Model: hashText(model), Item: hashText(item), Price: &price}
}

func TestHasherMatchesTheGame(t *testing.T) {
	// The game's identifiers for the Declasse Akane's first spoiler.
	if got := hashText("akane_spoiler_01"); got != "0x463C9ADC" {
		t.Errorf("got %s", got)
	}
	if got := hashText("vehiclemod_akane_spoiler_01"); got != "0x15DDA69C" {
		t.Errorf("got %s", got)
	}
}

func TestFitPartsNeedsBothIdentifiers(t *testing.T) {
	vehicles := []string{"bison", "akane"}
	words := partWords([]string{"bison_towbar_offr_02_mid", "akane_skirt_split_l_histr_01_hi", "prop_winch"}, vehicles)
	parts := []modPart{
		shopPart("Winch", "0x283ADBF6", "bison_towbar_offr_02", "vehiclemod_bison_towbar_offr_02", 1595),
		shopPart("Custom Skirts", "0x087AEEFA", "akane_skirt_histr_01", "vehiclemod_akane_skirt_histr_01", 200),
		shopPart("Coincidence", "0x283ADBF6", "akane_towbar_offr_02", "something_else", 1),
	}
	fitted := fitParts(parts, vehicles, words)
	if len(fitted["bison"]) != 1 || fitted["bison"][0].Name != "Winch" {
		t.Errorf("the winch should fit the Bison: %+v", fitted["bison"])
	}
	if len(fitted["akane"]) != 1 || fitted["akane"][0].Name != "Custom Skirts" {
		t.Errorf("only the skirts should fit the Akane: %+v", fitted["akane"])
	}
}

func TestModificationsOnlyRuleOutTracedTypes(t *testing.T) {
	winch := shopPart("Winch", "0x283ADBF6", "a", "b", 1595)
	hood := shopPart("Vented Hood", "0xE2B321F8", "c", "d", 400)
	cheapHood := shopPart("Street Hood", "0xE2B321F8", "e", "f", 250)
	lostHood := shopPart("Race Hood", "0xE2B321F8", "g", "h", 300)
	stock := shopPart("Stock Roof", "0xC3570C9D", "i", "j", 0)
	fitted := map[string][]modPart{"bison": {winch}, "akane": {hood, cheapHood, stock}}
	traced := fullyTracedTypes([]modPart{winch, hood, cheapHood, lostHood, stock}, fitted)

	akane := modifications(fitted["akane"], traced)
	if got := akane["hood"]; !got.Supported || got.Options != 2 || *got.Price != 250 {
		t.Errorf("unexpected hood summary: %+v", got)
	}
	if got, known := akane["winch"]; !known || got.Supported {
		t.Error("every winch was traced, so the Akane cannot have one")
	}
	if akane["roof"].Supported {
		t.Error("a stock part is not a modification")
	}
	if _, known := modifications(fitted["bison"], traced)["hood"]; known {
		t.Error("a hood is untraced, so the Bison's support must stay unknown")
	}
	if modifications(nil, traced) != nil {
		t.Error("a vehicle without parts must stay unknown")
	}
}

func TestPediaRecords(t *testing.T) {
	var source pediaData
	decode := func(text string, target any) {
		t.Helper()
		if err := json.Unmarshal([]byte(text), target); err != nil {
			t.Fatal(err)
		}
	}
	decode(`[
		{"id": "cheetah2", "name": "'95 Grotti Cheetah", "class": "Supercars",
		 "description": "Typically comes with advanced security.", "ratings": {"Strength": 3.00018}},
		{"id": "preset", "name": "1010 Cheetah", "class": "Ultra-Luxe", "standout": true, "how": "found",
		 "where": "found in a garage in La Perle"}
	]`, &source.vehicles)
	decode(`[{"handling": "cheetah2", "catalog_ids": ["cheetah2", "preset"], "summary": {"gears_forward": 5},
		"effective": {"WheelsHandlingData": {"0x241B25DE": 0.0}}}]`, &source.handling)
	decode(`[
		{"name": "Cheetah", "group": "VEHICLE", "sell": [{"transaction": "0xF6F67907", "cost": {"cash": 1}}]},
		{"name": "'95 Cheetah", "group": "VEHICLE", "sell": [{"transaction": "0xF6F67907", "cost": {"cash": 15250}}],
		 "transactions": [{"transaction": "0xF84593A4", "cost": {"cash": 32750}}]}
	]`, &source.prices)
	decode(`[{"model": "cheetah2", "entries": [
		{"near": "Hamlet", "share_in_set": 0.1}, {"near": "Gloriana Key", "share_in_set": 0.5}
	]}]`, &source.spawns)

	records := pediaRecords(source)
	cheetah, standout := records[0], records[1]
	want := map[string]any{
		"manufacturer": "Grotti", "class": "Super", "modelYear": 1995.0, "security": "Advanced", "strength": 3.0,
		"gears": 5.0, "drivetrain": "RWD", "sellValue": 16775.0, "baseSellValue": 15250.0, "registrationFee": 32750.0,
	}
	for key, value := range want {
		if cheetah.Attributes[key] != value {
			t.Errorf("%s: got %v, want %v", key, cheetah.Attributes[key], value)
		}
	}
	if cheetah.Name != "Grotti Cheetah '95" || cheetah.Spawns[0].Area != "Gloriana Key" {
		t.Errorf("unexpected name or spawns: %q %v", cheetah.Name, cheetah.Spawns)
	}
	if standout.Attributes["baseVehicle"] != "Grotti Cheetah '95" || standout.Attributes["class"] != "Super" {
		t.Errorf("a standout should inherit from its base vehicle: %v", standout.Attributes)
	}
	if len(standout.Spawns) != 1 || standout.Spawns[0].Area != "La Perle" {
		t.Errorf("unexpected standout spawn: %v", standout.Spawns)
	}
	if _, guessed := standout.Attributes["sellValue"]; guessed {
		t.Error("a standout's sell value is not published, so it must stay unknown")
	}
}
