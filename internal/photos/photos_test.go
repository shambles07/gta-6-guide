package photos

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"sync/atomic"
	"testing"
)

const pixel = "\x89PNG\r\n\x1a\n and the rest"

func openStore(t *testing.T, directory string) *Store {
	t.Helper()
	store, err := Open(directory)
	if err != nil {
		t.Fatal(err)
	}
	return store
}

func TestPhotosAreDownloadedOnceAndKept(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		_, _ = w.Write([]byte(pixel))
	}))
	directory := t.TempDir()
	store := openStore(t, directory)

	var visitors sync.WaitGroup
	for range 5 {
		visitors.Go(func() {
			if _, err := store.Path(t.Context(), server.URL); err != nil {
				t.Error(err)
			}
		})
	}
	visitors.Wait()
	if got := requests.Load(); got != 1 {
		t.Errorf("downloaded %d times", got)
	}

	server.Close()
	path, err := openStore(t, directory).Path(t.Context(), server.URL)
	if err != nil {
		t.Fatalf("a saved picture should work offline: %v", err)
	}
	if content, err := os.ReadFile(path); err != nil || string(content) != pixel {
		t.Errorf("unexpected content %q, %v", content, err)
	}
}

func TestFailuresPauseDownloads(t *testing.T) {
	var requests atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		requests.Add(1)
		_, _ = w.Write([]byte("<html>Not a picture</html>"))
	}))
	defer server.Close()
	store := openStore(t, t.TempDir())
	for _, name := range []string{"/a", "/b"} {
		if _, err := store.Path(t.Context(), server.URL+name); !errors.Is(err, ErrUnavailable) {
			t.Errorf("got %v", err)
		}
	}
	if got := requests.Load(); got != 1 {
		t.Errorf("tried %d times instead of waiting", got)
	}
}
