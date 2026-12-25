package importer

import (
	"regexp"
	"strconv"
	"strings"
)

// The game's shop lists every vehicle part but not which vehicle it fits. Each
// part has two hashed identifiers, though, and both are built from the vehicle's
// name: "akane_spoiler_01" and "vehiclemod_akane_spoiler_01". Hashing the names
// of the game's 3D part models for every vehicle therefore recovers the link.
//
// A link is accepted only when both 32-bit hashes match, so a coincidence is
// vanishingly unlikely.
const partItemPrefix = "vehiclemod_"

var (
	modelDetail = regexp.MustCompile(`_(?:mid|hi|lod)$`)
	partNumber  = regexp.MustCompile(`_?\d+[a-z]?$`)
	partSide    = regexp.MustCompile(`_(?:lf|rf|lr|rr|l|r|dside|pside)(_|$)`)
)

// modPart is one part from the game's shop catalog.
type modPart struct {
	ID       string   `json:"id"`
	Item     string   `json:"item"`
	Model    string   `json:"model"`
	Name     string   `json:"name"`
	Category string   `json:"category"`
	Price    *float64 `json:"price"`
}

// hasher computes the game's case-insensitive 32-bit "one at a time" hash. It
// can be extended piece by piece, which avoids rehashing shared prefixes.
type hasher uint32

func (h hasher) add(text string) hasher {
	for index := range len(text) {
		h += hasher(text[index])
		h += h << 10
		h ^= h >> 6
	}
	return h
}

func (h hasher) sum() uint32 {
	h += h << 3
	h ^= h >> 11
	return uint32(h + h<<15)
}

// partWords turns 3D model names such as "bison_towbar_offr_02_mid" into the
// part names that could follow any vehicle's name.
func partWords(models, vehicles []string) []string {
	isVehicle := map[string]bool{}
	for _, name := range vehicles {
		isVehicle[name] = true
	}
	words := map[string]bool{}
	for _, model := range models {
		for index := range len(model) {
			if model[index] != '_' || !isVehicle[model[:index]] {
				continue
			}
			word := modelDetail.ReplaceAllString(model[index+1:], "")
			// Left and right models share one shop part, and mounts share the
			// name of the part they hold.
			sideless := partSide.ReplaceAllString(word, "$1")
			for _, variant := range []string{word, sideless} {
				words[variant] = true
				words[strings.ReplaceAll(variant, "_split", "")] = true
				words[strings.ReplaceAll(variant, "_mnt", "")] = true
				words[partNumber.ReplaceAllString(variant, "")] = true
			}
		}
	}
	list := make([]string, 0, len(words))
	for word := range words {
		if word != "" {
			list = append(list, word)
		}
	}
	return list
}

// fitParts returns the parts that fit each vehicle.
func fitParts(parts []modPart, vehicles, words []string) map[string][]modPart {
	byModel := map[uint32][]modPart{}
	for _, part := range parts {
		if model, ok := parseHash(part.Model); ok {
			byModel[model] = append(byModel[model], part)
		}
	}
	fitted := map[string][]modPart{}
	for _, name := range vehicles {
		seen := map[string]bool{}
		modelPrefix := hasher(0).add(name + "_")
		itemPrefix := hasher(0).add(partItemPrefix + name + "_")
		for _, word := range words {
			for _, part := range byModel[modelPrefix.add(word).sum()] {
				item, ok := parseHash(part.Item)
				if ok && item == itemPrefix.add(word).sum() && !seen[part.ID] {
					seen[part.ID] = true
					fitted[name] = append(fitted[name], part)
				}
			}
		}
	}
	return fitted
}

func parseHash(text string) (uint32, bool) {
	digits, found := strings.CutPrefix(text, "0x")
	if !found {
		return 0, false
	}
	value, err := strconv.ParseUint(digits, 16, 32)
	return uint32(value), err == nil
}
