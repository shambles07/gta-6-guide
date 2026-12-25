package httpserver

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/shambles07/gta-6-guide/data"
	"github.com/shambles07/gta-6-guide/internal/catalog"
	"github.com/shambles07/gta-6-guide/internal/fieldnotes"
	"github.com/shambles07/gta-6-guide/internal/photos"
	"github.com/shambles07/gta-6-guide/internal/vehicle"
)

const winchNote = `{"gameVersion":"1.0.2","record":{"name":"Bravado Bison","checkedOn":"2026-12-25","modifications":{"winch":{"supported":true,"price":1595}}}}`

func newHandler(t *testing.T, directory string) http.Handler {
	t.Helper()
	reference, err := catalog.LoadReference(data.Files)
	if err != nil {
		t.Fatal(err)
	}
	notes, err := fieldnotes.Open(directory)
	if err != nil {
		t.Fatal(err)
	}
	pictures, err := photos.Open(directory)
	if err != nil {
		t.Fatal(err)
	}
	server := Server{
		Reference: reference, Notes: notes, Photos: pictures, Version: "test",
		Website: fstest.MapFS{"index.html": {Data: []byte("<title>Guide</title>")}},
	}
	return server.Handler()
}

func send(handler http.Handler, method, path, body string, headers ...string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	for i := 0; i < len(headers); i += 2 {
		request.Header.Set(headers[i], headers[i+1])
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func decode[T any](t *testing.T, response *httptest.ResponseRecorder) T {
	t.Helper()
	var value T
	if err := json.Unmarshal(response.Body.Bytes(), &value); err != nil {
		t.Fatalf("%v: %s", err, response.Body)
	}
	return value
}

func TestNotesUpdateTheCatalogAndSurviveRestart(t *testing.T) {
	directory := t.TempDir()
	if response := send(newHandler(t, directory), "POST", "/api/field-notes", winchNote); response.Code != http.StatusCreated {
		t.Fatalf("got %d: %s", response.Code, response.Body)
	}

	restarted := newHandler(t, directory)
	document := decode[catalog.Catalog](t, send(restarted, "GET", "/api/catalog", ""))
	for _, v := range document.Vehicles {
		if v.Name == "Bravado Bison" {
			if winch := v.Modifications["winch"]; !winch.Supported || winch.SourceID != "field-notes" {
				t.Errorf("unexpected winch: %+v", winch)
			}
			return
		}
	}
	t.Error("Bravado Bison is missing")
}

func TestExportIsAValidDataSource(t *testing.T) {
	handler := newHandler(t, t.TempDir())
	send(handler, "POST", "/api/field-notes", winchNote)
	exported := decode[vehicle.Layer](t, send(handler, "GET", "/api/field-notes/export", ""))
	reference, err := catalog.LoadReference(data.Files)
	if err != nil {
		t.Fatal(err)
	}
	if err := reference.Schema.ValidateLayer(exported); err != nil {
		t.Error(err)
	}
	if len(exported.Vehicles) != 1 {
		t.Errorf("got %d vehicles, want 1", len(exported.Vehicles))
	}
}

func TestBadRequests(t *testing.T) {
	handler := newHandler(t, t.TempDir())
	tests := map[string]struct {
		method, path, body string
		headers            []string
		want               int
	}{
		"malformed note":     {"POST", "/api/field-notes", "{", nil, http.StatusBadRequest},
		"invalid note":       {"POST", "/api/field-notes", `{"record":{"name":"X","attributes":{"speed":99}}}`, nil, http.StatusUnprocessableEntity},
		"other website":      {"POST", "/api/field-notes", winchNote, []string{"Sec-Fetch-Site", "cross-site"}, http.StatusForbidden},
		"missing note":       {"DELETE", "/api/field-notes/nope", "", nil, http.StatusNotFound},
		"unknown endpoint":   {"GET", "/api/nope", "", nil, http.StatusNotFound},
		"path traversal":     {"GET", "/api/screenshots/..%2Ffield-notes.json", "", nil, http.StatusBadRequest},
		"screenshot is text": {"PUT", "/api/field-notes/nope/screenshot", "hello", nil, http.StatusUnsupportedMediaType},
	}
	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			response := send(handler, test.method, test.path, test.body, test.headers...)
			if response.Code != test.want {
				t.Errorf("got %d, want %d: %s", response.Code, test.want, response.Body)
			}
		})
	}
}

func TestScreenshotLifecycle(t *testing.T) {
	handler := newHandler(t, t.TempDir())
	note := decode[fieldnotes.Note](t, send(handler, "POST", "/api/field-notes", winchNote))
	png := "\x89PNG\x0D\x0A\x1A\x0A"
	updated := decode[fieldnotes.Note](t, send(handler, "PUT", "/api/field-notes/"+note.ID+"/screenshot", png))
	image := "/api/screenshots/" + updated.Screenshot
	if response := send(handler, "GET", image, ""); response.Code != http.StatusOK || response.Body.String() != png {
		t.Errorf("screenshot was not returned: %d", response.Code)
	}
	if response := send(handler, "DELETE", "/api/field-notes/"+note.ID, ""); response.Code != http.StatusNoContent {
		t.Errorf("got %d", response.Code)
	}
	if response := send(handler, "GET", image, ""); response.Code != http.StatusNotFound {
		t.Error("deleting a note should delete its screenshot")
	}
}

func TestPhotosComeOnlyFromKnownVehicles(t *testing.T) {
	picture := "RIFF\x00\x00\x00\x00WEBPVP8 "
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(picture))
	}))
	defer remote.Close()
	directory := t.TempDir()
	notes, err := fieldnotes.Open(directory)
	if err != nil {
		t.Fatal(err)
	}
	pictures, err := photos.Open(directory)
	if err != nil {
		t.Fatal(err)
	}
	server := Server{
		Reference: catalog.Reference{Layers: []vehicle.Layer{{
			Vehicles: []vehicle.Record{{Name: "Bison", Photo: remote.URL}, {Name: "Dump"}},
		}}},
		Notes: notes, Photos: pictures, Website: fstest.MapFS{},
	}
	handler := server.Handler()
	if response := send(handler, "GET", "/api/photos/bison", ""); response.Code != http.StatusOK ||
		response.Header().Get("Content-Type") != "image/webp" || response.Body.String() != picture {
		t.Errorf("got %d %q", response.Code, response.Header().Get("Content-Type"))
	}
	for _, id := range []string{"dump", "unknown"} {
		if response := send(handler, "GET", "/api/photos/"+id, ""); response.Code != http.StatusNotFound {
			t.Errorf("%s: got %d", id, response.Code)
		}
	}
}
