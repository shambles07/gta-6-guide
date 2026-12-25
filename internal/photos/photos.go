// Package photos downloads vehicle pictures the first time they are needed and
// keeps them in the data folder, so that they also work offline afterwards.
package photos

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	folder          = "photos"
	userAgent       = "gta-6-guide"
	downloadTimeout = 20 * time.Second
	maxPhotoSize    = 5 << 20
	maxDownloads    = 4
	// After a failure, further downloads are skipped for a while so that a
	// page without internet access does not wait for every picture in turn.
	retryDelay = 30 * time.Second
)

// ErrUnavailable means that a picture could not be downloaded right now.
var ErrUnavailable = errors.New("the picture could not be downloaded")

// Store keeps downloaded pictures in a folder.
type Store struct {
	directory string
	client    *http.Client
	slots     chan struct{}

	lock       sync.Mutex
	inProgress map[string]*sync.Mutex
	retryAfter time.Time
}

// Open prepares a store inside the data folder.
func Open(dataDir string) (*Store, error) {
	directory := filepath.Join(dataDir, folder)
	if err := os.MkdirAll(directory, 0o750); err != nil {
		return nil, err
	}
	return &Store{
		directory:  directory,
		client:     &http.Client{Timeout: downloadTimeout},
		slots:      make(chan struct{}, maxDownloads),
		inProgress: map[string]*sync.Mutex{},
	}, nil
}

// Path returns the local copy of a picture, downloading it if needed.
func (s *Store) Path(ctx context.Context, url string) (string, error) {
	sum := sha256.Sum256([]byte(url))
	path := filepath.Join(s.directory, hex.EncodeToString(sum[:16]))

	// Two requests for the same picture must not download it twice.
	single := s.lockFor(url)
	single.Lock()
	defer single.Unlock()
	if _, err := os.Stat(path); err == nil {
		return path, nil
	}
	if s.isWaiting() {
		return "", ErrUnavailable
	}

	s.slots <- struct{}{}
	defer func() { <-s.slots }()
	image, err := s.download(ctx, url)
	if err != nil {
		if ctx.Err() == nil {
			s.waitBeforeRetrying()
			slog.Warn("could not download a picture", "url", url, "error", err)
		}
		return "", ErrUnavailable
	}
	return path, writeFile(path, image)
}

func (s *Store) lockFor(url string) *sync.Mutex {
	s.lock.Lock()
	defer s.lock.Unlock()
	if s.inProgress[url] == nil {
		s.inProgress[url] = &sync.Mutex{}
	}
	return s.inProgress[url]
}

func (s *Store) isWaiting() bool {
	s.lock.Lock()
	defer s.lock.Unlock()
	return time.Now().Before(s.retryAfter)
}

func (s *Store) waitBeforeRetrying() {
	s.lock.Lock()
	defer s.lock.Unlock()
	s.retryAfter = time.Now().Add(retryDelay)
}

func (s *Store) download(ctx context.Context, url string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", userAgent)
	response, err := s.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the server returned %s", response.Status)
	}
	image, err := io.ReadAll(io.LimitReader(response.Body, maxPhotoSize+1))
	if err != nil {
		return nil, err
	}
	if len(image) > maxPhotoSize {
		return nil, errors.New("the picture is too large")
	}
	if kind := http.DetectContentType(image); !strings.HasPrefix(kind, "image/") {
		return nil, fmt.Errorf("expected a picture but got %s", kind)
	}
	return image, nil
}

// writeFile saves through a temporary file so that a crash never leaves half a
// picture behind.
func writeFile(path string, content []byte) error {
	temporary := path + ".part"
	if err := os.WriteFile(temporary, content, 0o600); err != nil {
		return err
	}
	return os.Rename(temporary, path)
}
