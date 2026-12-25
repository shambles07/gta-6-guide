package importer

import (
	"cmp"
	"slices"
	"strings"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

// placeholderPrice is on every unnamed entry that puts an original part back,
// and on a few real parts whose name and price are not decoded yet.
const placeholderPrice = 25

// partCategories maps the shop's hashed categories to modification types.
// Towing parts share one category, so towingParts tells them apart by name.
var partCategories = map[string]string{
	"0x87BD310C": "spoiler", "0xCF144B0C": "spoiler", "0xE53E9017": "spoiler",
	"0x9A003BD4": "front-bumper", "0xF45D7091": "rear-bumper", "0xC960637C": "bull-bar",
	"0xE2B321F8": "hood", "0x087AEEFA": "side-skirts", "0x9F4D2E36": "side-skirts",
	"0xF18C8BF9": "exhaust", "0xC3570C9D": "roof", "0xB46AF632": "roof-rack",
	"0x5CDD495F": "roof-scoop", "0xD70C135D": "roof-lights", "0x38DF8E55": "hood-lights",
	"0xE6C31522": "splitter", "0xEEE5E56D": "diffuser", "0x16513903": "canards",
	"0xAFF22527": "side-steps", "0x63E5615D": "skid-plate", "0x887D350A": "bed-cage",
	"0xCE3C6463": "spare-wheel", "0xA3B41016": "intake", "0x67D18E29": "intake",
	"0xCD8E2E96": "roll-cage", "0xAE012E1D": "wheelie-bar", "0xB4968B29": "drag-chute",
	"0x406AEE15": "snorkel", "0xF126A8A8": "snorkel", "0x14E82285": "mirrors",
	"0xA7DC3D83": "windshield", "0x8068FDF0": "handguards", "0x6946D5BA": "sissy-bar",
	"0x6C58F3B5": "sump-guard", "0x08E64A60": "front-mudguard", "0x580CE8C0": "rear-mudguard",
	"0x86AE8ABD": "forks", "0x6E3AC525": "handlebars", "0x577E49EB": "sprocket",
	"0xBFFF7F24": "tank-cap", "0xC619BDFF": "seat", "0x9B2FB6BF": "plate-position",
	"0xFEB2531A": "luggage", "0x0F2D2B30": "fairing", "0xC7F4E818": "fairing",
	"0x3CAD8962": "nerf-bars",
}

var towingParts = map[string]string{
	"Winch": "winch", "Tow Hitch": "tow-hitch", "Ball Tow Hitch": "tow-hitch",
	"Tow Hook": "tow-hook", "Bolted Tow Hook": "tow-hook",
}

func (p modPart) kind() (string, bool) {
	if kind, towing := towingParts[p.Name]; towing {
		return kind, true
	}
	kind, known := partCategories[p.Category]
	return kind, known
}

// isUpgrade is false for parts that put the original back, and for entries that
// cannot be told apart from those.
func (p modPart) isUpgrade() bool {
	if p.Name == "" {
		return p.Price != nil && *p.Price > placeholderPrice
	}
	return !strings.HasPrefix(p.Name, "Stock ")
}

// fullyTracedTypes returns the types whose every part was linked to a vehicle.
// Only for these does a missing link prove that a vehicle has no such part.
func fullyTracedTypes(parts []modPart, fitted map[string][]modPart) []string {
	linked := map[string]bool{}
	for _, vehicleParts := range fitted {
		for _, part := range vehicleParts {
			linked[part.ID] = true
		}
	}
	untraced := map[string]bool{}
	for _, part := range parts {
		if kind, known := part.kind(); known {
			untraced[kind] = untraced[kind] || !linked[part.ID]
		}
	}
	traced := []string{}
	for kind, missing := range untraced {
		if !missing {
			traced = append(traced, kind)
		}
	}
	return traced
}

// modifications summarises the parts that fit one vehicle. Vehicles without any
// parts stay unknown, because the game may simply not let you modify them.
func modifications(parts []modPart, traced []string) map[string]vehicle.Modification {
	if len(parts) == 0 {
		return nil
	}
	result := map[string]vehicle.Modification{}
	for _, kind := range traced {
		result[kind] = vehicle.Modification{Supported: false}
	}
	unclear := map[string]bool{}
	for _, part := range parts {
		kind, known := part.kind()
		if !known {
			continue
		}
		if !part.isUpgrade() {
			unclear[kind] = true
			continue
		}
		current := result[kind]
		current.Supported = true
		current.Options++
		if part.Price != nil && (current.Price == nil || *part.Price < *current.Price) {
			current.Price = part.Price
		}
		if part.Price != nil && (current.MaxPrice == nil || *part.Price > *current.MaxPrice) {
			current.MaxPrice = part.Price
		}
		if part.Name != "" {
			current.Parts = append(current.Parts, vehicle.Part{Name: part.Name, Price: part.Price})
		}
		result[kind] = current
	}
	for kind, modification := range result {
		if unclear[kind] && !modification.Supported {
			delete(result, kind)
		}
		slices.SortFunc(modification.Parts, comparePartPrices)
	}
	return result
}

func comparePartPrices(a, b vehicle.Part) int {
	price := func(part vehicle.Part) float64 {
		if part.Price == nil {
			return 0
		}
		return *part.Price
	}
	return cmp.Or(cmp.Compare(price(a), price(b)), strings.Compare(a.Name, b.Name))
}
