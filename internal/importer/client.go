// Package importer converts external vehicle data into catalog layers.
package importer

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

const (
	userAgent       = "gta-6-guide-importer"
	requestTimeout  = 60 * time.Second
	maxResponseSize = 64 << 20
)

var httpClient = &http.Client{Timeout: requestTimeout}

func getJSON(ctx context.Context, url string, headers map[string]string, target any) error {
	body, err := getBytes(ctx, url, headers)
	if err != nil {
		return err
	}
	return json.Unmarshal(body, target)
}

func getBytes(ctx context.Context, url string, headers map[string]string) ([]byte, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("User-Agent", userAgent)
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	response, err := httpClient.Do(request)
	if err != nil {
		return nil, err
	}
	defer func() { _ = response.Body.Close() }()

	body, err := io.ReadAll(io.LimitReader(response.Body, maxResponseSize))
	if err != nil {
		return nil, err
	}
	// A partial response is expected only when the caller asked for a range.
	if response.StatusCode != http.StatusOK && response.StatusCode != http.StatusPartialContent {
		return nil, fmt.Errorf("%s returned %s: %.300s", request.URL.Host, response.Status, body)
	}
	return body, nil
}

func today() string {
	return time.Now().UTC().Format(time.DateOnly)
}
