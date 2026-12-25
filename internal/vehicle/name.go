package vehicle

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

var (
	modelYear = regexp.MustCompile(`^\d{2}$`)
	accents   = strings.NewReplacer(
		"ü", "u", "ö", "o", "ä", "a", "é", "e", "è", "e", "ê", "e",
		"á", "a", "í", "i", "ó", "o", "ñ", "n", "ç", "c",
	)
)

func nameTokens(name string) []string {
	folded := accents.Replace(strings.ToLower(name))
	folded = strings.NewReplacer("'", "", "’", "").Replace(folded)
	return strings.FieldsFunc(folded, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
}

// Slug converts a display name to a URL-safe identifier.
func Slug(name string) string {
	return strings.Join(nameTokens(name), "-")
}

// MatchKey identifies a vehicle regardless of word order, so that
// "'95 Grotti Cheetah" and "Grotti Cheetah '95" are treated as the same car.
func MatchKey(name string) string {
	tokens := nameTokens(name)
	slices.Sort(tokens)
	return strings.Join(tokens, " ")
}

// YearlessKey is MatchKey without a two-digit model year. The second result
// reports whether a year was removed.
func YearlessKey(name string) (string, bool) {
	tokens := nameTokens(name)
	kept := slices.DeleteFunc(slices.Clone(tokens), modelYear.MatchString)
	slices.Sort(kept)
	return strings.Join(kept, " "), len(kept) != len(tokens)
}
