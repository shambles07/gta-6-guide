package catalog

import (
	"errors"
	"fmt"
	"net/url"
	"slices"
	"time"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

// Field types understood by the catalog and the website.
const (
	typeNumber   = "number"
	typeCategory = "category"
	typeText     = "text"
	typeBoolean  = "boolean"
)

// Field describes one vehicle attribute.
type Field struct {
	Key           string   `json:"key"`
	Label         string   `json:"label"`
	Type          string   `json:"type"`
	Group         string   `json:"group"`
	Format        string   `json:"format,omitempty"`
	Values        []string `json:"values,omitempty"`
	Upgradable    bool     `json:"upgradable,omitempty"`
	LowerIsBetter bool     `json:"lowerIsBetter,omitempty"`
}

// ModificationType is a kind of part that a vehicle may accept.
type ModificationType struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Category string `json:"category"`
}

// Schema lists the attributes and modification types a record may use.
type Schema struct {
	Fields            []Field            `json:"fields"`
	ModificationTypes []ModificationType `json:"modificationTypes"`
}

func (s Schema) field(key string) (Field, bool) {
	index := slices.IndexFunc(s.Fields, func(f Field) bool { return f.Key == key })
	if index < 0 {
		return Field{}, false
	}
	return s.Fields[index], true
}

func (s Schema) hasModification(key string) bool {
	return slices.ContainsFunc(s.ModificationTypes, func(m ModificationType) bool { return m.Key == key })
}

// ValidateLayer checks a layer's metadata and every record in it.
func (s Schema) ValidateLayer(layer vehicle.Layer) error {
	var problems []error
	if layer.Source.ID == "" || layer.Source.Name == "" {
		problems = append(problems, errors.New("source needs an id and a name"))
	}
	if err := validateDate(layer.CheckedOn); err != nil {
		problems = append(problems, err)
	}
	seen := map[string]bool{}
	for _, record := range layer.Vehicles {
		key := vehicle.MatchKey(record.Name)
		if seen[key] {
			problems = append(problems, fmt.Errorf("%s: listed twice", record.Name))
		}
		seen[key] = true
		if err := s.ValidateRecord(record); err != nil {
			problems = append(problems, fmt.Errorf("%s: %w", record.Name, err))
		}
	}
	return errors.Join(problems...)
}

// ValidateRecord checks one record against the schema.
func (s Schema) ValidateRecord(record vehicle.Record) error {
	var problems []error
	if vehicle.Slug(record.Name) == "" {
		problems = append(problems, errors.New("name is required"))
	}
	if record.CheckedOn != "" {
		problems = append(problems, validateDate(record.CheckedOn))
	}
	for key, value := range record.Attributes {
		problems = append(problems, s.validateAttribute(key, value))
	}
	problems = append(problems, s.validateUpgraded(record.Upgraded))
	for key, modification := range record.Modifications {
		if !s.hasModification(key) {
			problems = append(problems, fmt.Errorf("unknown modification %q", key))
		}
		for _, price := range []*float64{modification.Price, modification.MaxPrice} {
			if price != nil && *price < 0 {
				problems = append(problems, fmt.Errorf("%s: price cannot be negative", key))
			}
		}
		problems = append(problems, s.validateUpgraded(modification.Upgraded))
	}
	for _, spawn := range record.Spawns {
		if spawn.Area == "" {
			problems = append(problems, errors.New("spawn area is required"))
		}
	}
	for _, link := range record.MapLinks {
		problems = append(problems, validateLink(link.URL))
	}
	for _, link := range []string{record.URL, record.Photo} {
		if link != "" {
			problems = append(problems, validateLink(link))
		}
	}
	return errors.Join(problems...)
}

func (s Schema) validateAttribute(key string, value any) error {
	field, known := s.field(key)
	if !known {
		return fmt.Errorf("unknown attribute %q", key)
	}
	switch field.Type {
	case typeNumber:
		number, ok := value.(float64)
		if !ok {
			return fmt.Errorf("%s must be a number", key)
		}
		return validateNumber(field, number)
	case typeBoolean:
		if _, ok := value.(bool); !ok {
			return fmt.Errorf("%s must be true or false", key)
		}
	case typeCategory, typeText:
		text, ok := value.(string)
		if !ok || text == "" {
			return fmt.Errorf("%s must be text", key)
		}
		if len(field.Values) > 0 && !slices.Contains(field.Values, text) {
			return fmt.Errorf("%s must be one of %v", key, field.Values)
		}
	default:
		return fmt.Errorf("%s has unsupported type %q", key, field.Type)
	}
	return nil
}

func (s Schema) validateUpgraded(stats map[string]float64) error {
	var problems []error
	for key, value := range stats {
		field, known := s.field(key)
		if !known || !field.Upgradable {
			problems = append(problems, fmt.Errorf("%q is not an upgradable stat", key))
			continue
		}
		problems = append(problems, validateNumber(field, value))
	}
	return errors.Join(problems...)
}

func validateNumber(field Field, value float64) error {
	if value < 0 {
		return fmt.Errorf("%s cannot be negative", field.Key)
	}
	if field.Format == "rating" && value > 10 {
		return fmt.Errorf("%s must be between 0 and 10", field.Key)
	}
	return nil
}

func validateDate(value string) error {
	if _, err := time.Parse(time.DateOnly, value); err != nil {
		return fmt.Errorf("date %q must look like 2026-12-25", value)
	}
	return nil
}

func validateLink(value string) error {
	link, err := url.Parse(value)
	if err != nil || link.Scheme != "https" || link.Host == "" {
		return fmt.Errorf("link %q must start with https://", value)
	}
	return nil
}
