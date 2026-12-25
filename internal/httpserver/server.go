// Package httpserver exposes the catalog, field notes, and website over HTTP.
package httpserver

import (
	"compress/gzip"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"path"
	"slices"
	"strings"

	"github.com/shambles07/gta-6-guide/internal/catalog"
	"github.com/shambles07/gta-6-guide/internal/fieldnotes"
	"github.com/shambles07/gta-6-guide/internal/photos"
	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const (
	maxNoteSize       = 256 << 10
	maxScreenshotSize = 15 << 20
)

// screenshotTypes maps accepted image types to file extensions.
var screenshotTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
}

// Server holds everything the handlers need.
type Server struct {
	Reference catalog.Reference
	Imported  []vehicle.Layer
	Notes     *fieldnotes.Store
	Photos    *photos.Store
	Website   fs.FS
	Version   string
}

// Handler returns the complete HTTP handler.
func (s *Server) Handler() http.Handler {
	photoURLs := map[string]string{}
	for _, listed := range s.reference().Build().Vehicles {
		photoURLs[listed.ID] = listed.Photo
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "version": s.Version})
	})
	mux.HandleFunc("GET /api/catalog", s.getCatalog)
	mux.HandleFunc("GET /api/photos/{id}", s.getPhoto(photoURLs))
	mux.HandleFunc("GET /api/field-notes", s.listNotes)
	mux.HandleFunc("POST /api/field-notes", s.addNote)
	mux.HandleFunc("GET /api/field-notes/export", s.exportNotes)
	mux.HandleFunc("DELETE /api/field-notes/{id}", s.deleteNote)
	mux.HandleFunc("PUT /api/field-notes/{id}/screenshot", s.addScreenshot)
	mux.HandleFunc("GET /api/screenshots/{name}", s.getScreenshot)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "No such endpoint.")
	})
	mux.Handle("/", s.website())

	// There are no logins, so stop other websites from submitting notes
	// through a visitor's browser.
	return securityHeaders(http.NewCrossOriginProtection().Handler(mux))
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) website() http.Handler {
	files := http.FileServerFS(s.Website)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}

// reference adds the user's imports just below the bundled data.
func (s *Server) reference() catalog.Reference {
	reference := s.Reference
	reference.Layers = slices.Concat(reference.Layers, s.Imported)
	return reference
}

func (s *Server) getCatalog(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Vary", "Accept-Encoding")
	// Field notes outrank everything.
	document := s.reference().Build(s.Notes.Layer())
	if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		writeJSON(w, http.StatusOK, document)
		return
	}
	// The list is several megabytes of repetitive text, so compress it.
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Encoding", "gzip")
	compressed := gzip.NewWriter(w)
	if err := errors.Join(json.NewEncoder(compressed).Encode(document), compressed.Close()); err != nil {
		slog.Warn("could not send response", "error", err)
	}
}

// getPhoto serves pictures by vehicle, so visitors can only make the server
// download addresses that are part of its own data.
func (s *Server) getPhoto(urls map[string]string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		url := urls[r.PathValue("id")]
		if url == "" {
			writeError(w, http.StatusNotFound, "There is no picture of that vehicle.")
			return
		}
		file, err := s.Photos.Path(r.Context(), url)
		if errors.Is(err, photos.ErrUnavailable) {
			w.Header().Set("Cache-Control", "no-store")
			writeError(w, http.StatusBadGateway, "The picture could not be downloaded. Try again later.")
			return
		}
		if err != nil {
			serverError(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=604800")
		http.ServeFile(w, r, file)
	}
}

func (s *Server) listNotes(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, s.Notes.List())
}

func (s *Server) addNote(w http.ResponseWriter, r *http.Request) {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxNoteSize))
	decoder.DisallowUnknownFields()
	var note fieldnotes.Note
	if err := decoder.Decode(&note); err != nil {
		writeError(w, http.StatusBadRequest, "The note could not be read: "+err.Error())
		return
	}
	if err := s.Reference.Schema.ValidateRecord(note.Record); err != nil {
		writeError(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	saved, err := s.Notes.Add(note)
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, saved)
}

func (s *Server) deleteNote(w http.ResponseWriter, r *http.Request) {
	if err := s.Notes.Delete(r.PathValue("id")); errors.Is(err, fieldnotes.ErrNotFound) {
		writeError(w, http.StatusNotFound, "That note no longer exists.")
	} else if err != nil {
		serverError(w, r, err)
	} else {
		w.WriteHeader(http.StatusNoContent)
	}
}

func (s *Server) exportNotes(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Disposition", `attachment; filename="field-notes.json"`)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	// The export is committed to the repository, so it is indented for review.
	encoder := json.NewEncoder(w)
	encoder.SetIndent("", "    ")
	if err := encoder.Encode(s.Notes.Layer()); err != nil {
		slog.Warn("could not send response", "error", err)
	}
}

func (s *Server) addScreenshot(w http.ResponseWriter, r *http.Request) {
	image, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxScreenshotSize))
	if err != nil {
		writeError(w, http.StatusRequestEntityTooLarge, "Screenshots can be up to 15 MB.")
		return
	}
	extension, accepted := screenshotTypes[http.DetectContentType(image)]
	if !accepted {
		writeError(w, http.StatusUnsupportedMediaType, "Use a JPEG, PNG, or WebP image.")
		return
	}
	note, err := s.Notes.AttachScreenshot(r.PathValue("id"), extension, image)
	if errors.Is(err, fieldnotes.ErrNotFound) {
		writeError(w, http.StatusNotFound, "That note no longer exists.")
		return
	}
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, note)
}

func (s *Server) getScreenshot(w http.ResponseWriter, r *http.Request) {
	name := path.Base(r.PathValue("name"))
	if strings.HasPrefix(name, ".") {
		http.NotFound(w, r)
		return
	}
	http.ServeFile(w, r, s.Notes.ScreenshotPath(name))
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Warn("could not send response", "error", err)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func serverError(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "error", err)
	writeError(w, http.StatusInternalServerError, "The server could not save that. Check its log for details.")
}
