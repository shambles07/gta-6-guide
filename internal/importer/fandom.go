package importer

import (
	"cmp"
	"context"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	fandomAPI       = "https://gta.fandom.com/api.php"
	fandomWiki      = "https://gta.fandom.com/wiki/"
	fandomListPage  = "Vehicles in GTA VI"
	fandomBatchSize = 40
)

// fandomClasses maps section headings on the list page to in-game classes.
// Sections that are missing here, such as trailers, are skipped.
var fandomClasses = map[string]string{
	"Coupes":              "Coupes",
	"Muscle Cars":         "Muscle",
	"Off-Road Vehicles":   "Off-Road",
	"Pickups":             "Pickups",
	"Sedans":              "Sedans",
	"Sports Cars":         "Sports",
	"Supercars":           "Super",
	"SUVs":                "SUVs",
	"Vans":                "Vans",
	"Bikes":               "Motorcycles",
	"Watercraft":          "Boats",
	"Aircraft":            "Aircraft",
	"Trucks":              "Trucks",
	"Utility Vehicles":    "Utility",
	"Emergency Vehicles":  "Emergency",
	"Military Vehicles":   "Military",
	"Industrial Vehicles": "Industrial",
	"Transport Vehicles":  "Service",
}

// fandomBicycles lists bicycles whose pages do not say so. The wiki groups them
// with motorcycles, but they cannot be sold.
var fandomBicycles = []string{"Aerobike", "BMX", "Cruiser", "Crusher", "Scorcher"}

var shortMakers = map[string]string{
	"Bürgerfahrzeug":             "BF",
	"Liberty City Cycles":        "LCC",
	"Western Motorcycle Company": "Western",
}

var (
	headingLine  = regexp.MustCompile(`^=+\s*(.*?)\s*=+$`)
	galleryLine  = regexp.MustCompile(`^([^|]+)\.\w+\|(.*)\|link=(.+)$`)
	captionMaker = regexp.MustCompile(`\|(?:'\d{2} )?\[\[([^\]|]+)\]\] \[\[`)
	wikiLink     = regexp.MustCompile(`\[\[(?:[^\]|]*\|)?([^\]]*)\]\]`)
	wikiTemplate = regexp.MustCompile(`\{\{[^{}]*\}\}`)
	leadingYear  = regexp.MustCompile(`^'(\d{2})\s+(.*)$`)
	infoboxMaker = regexp.MustCompile(`(?m)^\|manufacturer\s*=\s*\[\[(?:[^\]|]*\|)?([^\]]+)\]\]\s*$`)
	specGame     = regexp.MustCompile(`(?m)^\|game(\d)\s*=\s*VI\s*$`)
	specLine     = regexp.MustCompile(`(?m)^\|game(\d)_(gears|mass)\s*=[ \t]*(\d+)\s*$`)
	bicyclePage  = regexp.MustCompile(`(?i)(?m)\[\[Category:(?:Bicycles|Cycles)|^\|(?:type|body_style)\s*=.*(?:bicycle|bmx|mountain bike)`)
)

type fandomEntry struct {
	name  string
	maker string
	page  string
	class string
}

type fandomPage struct {
	Title     string `json:"title"`
	Revisions []struct {
		Slots struct {
			Main struct {
				Text string `json:"*"`
			} `json:"main"`
		} `json:"slots"`
	} `json:"revisions"`
}

type fandomResponse struct {
	Query struct {
		Normalized []fandomRename        `json:"normalized"`
		Redirects  []fandomRename        `json:"redirects"`
		Pages      map[string]fandomPage `json:"pages"`
	} `json:"query"`
}

type fandomRename struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// Fandom builds a layer from the CC BY-SA licensed GTA Wiki.
func Fandom(ctx context.Context) (vehicle.Layer, error) {
	lists, err := fetchFandomPages(ctx, []string{fandomListPage})
	if err != nil {
		return vehicle.Layer{}, err
	}
	entries := parseFandomList(lists[fandomListPage])

	titles := []string{}
	for _, entry := range entries {
		if !slices.Contains(titles, entry.page) {
			titles = append(titles, entry.page)
		}
	}
	pages := map[string]string{}
	for batch := range slices.Chunk(titles, fandomBatchSize) {
		texts, err := fetchFandomPages(ctx, batch)
		if err != nil {
			return vehicle.Layer{}, err
		}
		for title, text := range texts {
			pages[title] = text
		}
	}

	layer := vehicle.Layer{
		Source: vehicle.Source{
			ID: "fandom", Name: "GTA Wiki on Fandom",
			URL:     fandomWiki + "Vehicles_in_GTA_VI",
			Licence: "CC BY-SA 3.0",
		},
		CheckedOn: today(),
	}
	makers := knownMakers(lists[fandomListPage], pages)
	seen := map[string]bool{}
	for _, entry := range entries {
		record := fandomRecord(entry, pages[entry.page], makers)
		if key := vehicle.MatchKey(record.Name); !seen[key] {
			seen[key] = true
			layer.Vehicles = append(layer.Vehicles, record)
		}
	}
	return layer, nil
}

func fetchFandomPages(ctx context.Context, titles []string) (map[string]string, error) {
	query := url.Values{
		"action": {"query"}, "format": {"json"}, "redirects": {"1"},
		"prop": {"revisions"}, "rvprop": {"content"}, "rvslots": {"main"},
		"titles": {strings.Join(titles, "|")},
	}
	var response fandomResponse
	if err := getJSON(ctx, fandomAPI+"?"+query.Encode(), nil, &response); err != nil {
		return nil, err
	}
	texts := map[string]string{}
	for _, page := range response.Query.Pages {
		if len(page.Revisions) > 0 {
			texts[page.Title] = page.Revisions[0].Slots.Main.Text
		}
	}
	// Redirects can follow a normalized title, so apply them in reverse order.
	for _, rename := range slices.Concat(response.Query.Redirects, response.Query.Normalized) {
		if text, found := texts[rename.To]; found {
			texts[rename.From] = text
		}
	}
	return texts, nil
}

func parseFandomList(text string) []fandomEntry {
	entries := []fandomEntry{}
	class := ""
	for line := range strings.Lines(text) {
		line = strings.TrimSpace(line)
		if heading := headingLine.FindStringSubmatch(line); heading != nil {
			class = fandomClasses[heading[1]]
			continue
		}
		match := galleryLine.FindStringSubmatch(line)
		if match == nil || class == "" {
			continue
		}
		page, _, _ := strings.Cut(match[3], "#")
		entries = append(entries, fandomEntry{
			name:  fandomName(match[1], match[2]),
			maker: imageMaker(match[1], match[2]),
			page:  strings.TrimSpace(page),
			class: class,
		})
	}
	return entries
}

// fandomName prefers the image file name, which includes the manufacturer more
// often than the caption does, when it covers every word in the caption.
func fandomName(file, caption string) string {
	caption = wikiTemplate.ReplaceAllString(caption, "")
	caption = strings.TrimSpace(wikiLink.ReplaceAllString(caption, "$1"))
	name := caption
	candidate := strings.ReplaceAll(file, "_", " ")
	if containsAllWords(candidate, caption) {
		name = candidate
	}
	if match := leadingYear.FindStringSubmatch(name); match != nil {
		return match[2] + " '" + match[1]
	}
	return name
}

// imageMaker reads the manufacturer from an image such as "Western_Nightblade"
// when the caption only names the model.
func imageMaker(file, caption string) string {
	model := wikiTemplate.ReplaceAllString(caption, "")
	model = strings.TrimSpace(wikiLink.ReplaceAllString(model, "$1"))
	maker, found := strings.CutSuffix(strings.ReplaceAll(file, "_", " "), " "+model)
	if !found || strings.HasPrefix(maker, "'") || strings.ContainsAny(maker, "0123456789") {
		return ""
	}
	return maker
}

func containsAllWords(text, words string) bool {
	available := strings.Fields(vehicle.MatchKey(text))
	for _, word := range strings.Fields(vehicle.MatchKey(words)) {
		if !slices.Contains(available, word) {
			return false
		}
	}
	return true
}

// knownMakers collects manufacturer names from infoboxes and from list captions
// that link the manufacturer and the model separately.
func knownMakers(list string, pages map[string]string) []string {
	makers := []string{}
	add := func(maker string) {
		if maker = makerName(maker); maker != "" && !slices.Contains(makers, maker) {
			makers = append(makers, maker)
		}
	}
	for line := range strings.Lines(list) {
		if match := captionMaker.FindStringSubmatch(line); match != nil {
			add(match[1])
		}
	}
	for _, text := range pages {
		if match := infoboxMaker.FindStringSubmatch(text); match != nil {
			add(match[1])
		}
	}
	// Try longer names first so that "Maibatsu Marine" beats "Maibatsu".
	slices.SortFunc(makers, func(a, b string) int {
		return cmp.Or(len(b)-len(a), strings.Compare(a, b))
	})
	return makers
}

// makerName uses the short badge name where the wiki spells it out.
func makerName(name string) string {
	name = strings.TrimSpace(name)
	if short, known := shortMakers[name]; known {
		return short
	}
	return name
}

func fandomRecord(entry fandomEntry, text string, makers []string) vehicle.Record {
	attributes := map[string]any{"class": entry.class}
	if entry.class == "Motorcycles" && (slices.Contains(fandomBicycles, entry.page) || bicyclePage.MatchString(text)) {
		attributes["class"] = "Cycles"
	}
	name := entry.name
	named := slices.IndexFunc(makers, func(maker string) bool {
		return strings.HasPrefix(strings.ToLower(name), strings.ToLower(maker)+" ")
	})
	if named >= 0 {
		attributes["manufacturer"] = makers[named]
	} else if match := infoboxMaker.FindStringSubmatch(text); match != nil {
		maker := makerName(match[1])
		attributes["manufacturer"] = maker
		if !containsAllWords(name, maker) {
			name = maker + " " + name
		}
	} else if entry.maker != "" {
		attributes["manufacturer"] = entry.maker
	}
	if _, year, dated := strings.Cut(name, "'"); dated {
		if value, err := strconv.ParseFloat(year, 64); err == nil {
			attributes["modelYear"] = fullYear(value)
		}
	}

	// Pages cover several games, so only read figures labelled as GTA VI.
	sections := map[string]bool{}
	for _, game := range specGame.FindAllStringSubmatch(text, -1) {
		sections[game[1]] = true
	}
	for _, match := range specLine.FindAllStringSubmatch(text, -1) {
		value, err := strconv.ParseFloat(match[3], 64)
		if err != nil || !sections[match[1]] {
			continue
		}
		key := map[string]string{"gears": "gears", "mass": "massKg"}[match[2]]
		attributes[key] = value
	}
	return vehicle.Record{
		Name:       name,
		URL:        fandomWiki + url.PathEscape(strings.ReplaceAll(entry.page, " ", "_")),
		Attributes: attributes,
	}
}

// fullYear expands a two-digit year, treating 27 onwards as the 1900s because
// the game is set in 2026.
func fullYear(short float64) float64 {
	const latestYear = 26
	if short > latestYear {
		return 1900 + short
	}
	return 2000 + short
}
