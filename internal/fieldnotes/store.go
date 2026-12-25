// Package fieldnotes stores the player's own in-game research.
package fieldnotes

import (
	"cmp"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	notesFile      = "field-notes.json"
	screenshotsDir = "screenshots"
)

// ErrNotFound means no note has the requested ID.
var ErrNotFound = errors.New("field note not found")

// Note is one visit to a vehicle or mod shop.
type Note struct {
	ID          string         `json:"id"`
	CreatedAt   time.Time      `json:"createdAt"`
	GameVersion string         `json:"gameVersion,omitempty"`
	Comment     string         `json:"comment,omitempty"`
	Screenshot  string         `json:"screenshot,omitempty"`
	Record      vehicle.Record `json:"record"`
}

// Store keeps notes in a single JSON file so they are easy to read and back up.
type Store struct {
	directory string
	mutex     sync.RWMutex
	notes     []Note
}

// Open loads the notes in directory, creating it when needed.
func Open(directory string) (*Store, error) {
	if err := os.MkdirAll(filepath.Join(directory, screenshotsDir), 0o750); err != nil {
		return nil, err
	}
	store := &Store{directory: directory, notes: []Note{}}
	content, err := os.ReadFile(filepath.Join(directory, notesFile))
	if errors.Is(err, fs.ErrNotExist) {
		return store, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(content, &store.notes); err != nil {
		return nil, fmt.Errorf("%s: %w", notesFile, err)
	}
	return store, nil
}

// List returns every note, newest first.
func (s *Store) List() []Note {
	s.mutex.RLock()
	defer s.mutex.RUnlock()
	notes := slices.Clone(s.notes)
	slices.SortStableFunc(notes, func(a, b Note) int { return b.CreatedAt.Compare(a.CreatedAt) })
	return notes
}

// Add saves a new note and returns it with its ID.
func (s *Store) Add(note Note) (Note, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	note.ID = rand.Text()
	note.CreatedAt = time.Now().UTC()
	note.Screenshot = ""
	note.Record.CheckedOn = cmp.Or(note.Record.CheckedOn, note.CreatedAt.Format(time.DateOnly))
	return note, s.replace(append(slices.Clone(s.notes), note))
}

// Delete removes a note and its screenshot.
func (s *Store) Delete(id string) error {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	index := s.index(id)
	if index < 0 {
		return ErrNotFound
	}
	screenshot := s.notes[index].Screenshot
	if err := s.replace(slices.Delete(slices.Clone(s.notes), index, index+1)); err != nil {
		return err
	}
	return s.removeScreenshot(screenshot)
}

// AttachScreenshot saves an image for a note, replacing any earlier one.
func (s *Store) AttachScreenshot(id, extension string, image []byte) (Note, error) {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	index := s.index(id)
	if index < 0 {
		return Note{}, ErrNotFound
	}
	name := rand.Text() + extension
	if err := writeAtomically(s.ScreenshotPath(name), image); err != nil {
		return Note{}, err
	}
	notes := slices.Clone(s.notes)
	previous := notes[index].Screenshot
	notes[index].Screenshot = name
	if err := s.replace(notes); err != nil {
		return Note{}, errors.Join(err, s.removeScreenshot(name))
	}
	return notes[index], s.removeScreenshot(previous)
}

// ScreenshotPath returns where a screenshot is stored. Only the base name is
// used, so a request cannot reach files elsewhere.
func (s *Store) ScreenshotPath(name string) string {
	return filepath.Join(s.directory, screenshotsDir, filepath.Base(name))
}

// Layer combines the notes into one catalog layer. Newer notes win.
func (s *Store) Layer() vehicle.Layer {
	records := map[string]*vehicle.Record{}
	order := []string{}
	for _, note := range s.List() {
		key := vehicle.MatchKey(note.Record.Name)
		combined, exists := records[key]
		if !exists {
			combined = &vehicle.Record{
				Name:          note.Record.Name,
				CheckedOn:     note.Record.CheckedOn,
				Attributes:    map[string]any{},
				Upgraded:      map[string]float64{},
				Modifications: map[string]vehicle.Modification{},
			}
			records[key] = combined
			order = append(order, key)
		}
		fillMissing(combined.Attributes, note.Record.Attributes)
		fillMissing(combined.Upgraded, note.Record.Upgraded)
		fillMissing(combined.Modifications, note.Record.Modifications)
		combined.Spawns = appendNew(combined.Spawns, note.Record.Spawns)
		combined.MapLinks = appendNew(combined.MapLinks, note.Record.MapLinks)
	}

	layer := vehicle.Layer{
		Source:    vehicle.Source{ID: "field-notes", Name: "Verified in-game", Licence: "CC BY-SA 3.0"},
		CheckedOn: time.Now().UTC().Format(time.DateOnly),
		Vehicles:  []vehicle.Record{},
	}
	for _, key := range order {
		layer.Vehicles = append(layer.Vehicles, *records[key])
	}
	return layer
}

func (s *Store) index(id string) int {
	return slices.IndexFunc(s.notes, func(n Note) bool { return n.ID == id })
}

func (s *Store) replace(notes []Note) error {
	content, err := json.MarshalIndent(notes, "", "    ")
	if err != nil {
		return err
	}
	if err := writeAtomically(filepath.Join(s.directory, notesFile), content); err != nil {
		return err
	}
	s.notes = notes
	return nil
}

func (s *Store) removeScreenshot(name string) error {
	if name == "" {
		return nil
	}
	return os.Remove(s.ScreenshotPath(name))
}

func fillMissing[V any](target, extra map[string]V) {
	merged := maps.Clone(extra)
	maps.Copy(merged, target)
	maps.Copy(target, merged)
}

func appendNew[T comparable](existing, extra []T) []T {
	for _, item := range extra {
		if !slices.Contains(existing, item) {
			existing = append(existing, item)
		}
	}
	return existing
}

// writeAtomically avoids leaving a half-written file if the process stops.
func writeAtomically(path string, content []byte) error {
	temporary, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	_, writeErr := temporary.Write(content)
	syncErr := temporary.Sync()
	closeErr := temporary.Close()
	if err := errors.Join(writeErr, syncErr, closeErr); err != nil {
		return errors.Join(err, os.Remove(temporary.Name()))
	}
	return os.Rename(temporary.Name(), path)
}
