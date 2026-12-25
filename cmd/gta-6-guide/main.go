// Command gta-6-guide serves the GTA 6 vehicle guide and imports its data.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/shambles07/gta-6-guide/data"
	"github.com/shambles07/gta-6-guide/internal/catalog"
	"github.com/shambles07/gta-6-guide/internal/fieldnotes"
	"github.com/shambles07/gta-6-guide/internal/httpserver"
	"github.com/shambles07/gta-6-guide/internal/importer"
	"github.com/shambles07/gta-6-guide/internal/photos"
	"github.com/shambles07/gta-6-guide/internal/vehicle"
	"github.com/shambles07/gta-6-guide/web"
)

const (
	defaultAddress  = ":8988"
	defaultDataDir  = "local-data"
	importFile      = "vice-city-import.json"
	viceCityKeyName = "VICE_CITY_API_KEY"
	usage           = `Usage: gta-6-guide [command] [options]

Commands:
  serve             Run the website (default)
  import vice-city  Download full vehicle data using VICE_CITY_API_KEY
  import SOURCE     Refresh bundled data (for maintainers): fandom, gta-atlas,
                    leonidapedia, or leonidapedia-models
  validate          Check the bundled data
  healthcheck       Check that a running server responds
  version           Show the version
`
)

// version is replaced at build time.
var version = "dev"

func main() {
	if err := run(os.Args[1:]); err != nil {
		if !errors.Is(err, flag.ErrHelp) {
			fmt.Fprintln(os.Stderr, "Error:", err)
			os.Exit(1)
		}
	}
}

func run(arguments []string) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	command := "serve"
	if len(arguments) > 0 && arguments[0][:min(1, len(arguments[0]))] != "-" {
		command, arguments = arguments[0], arguments[1:]
	}
	switch command {
	case "serve":
		return serve(ctx, arguments)
	case "import":
		return importData(ctx, arguments)
	case "validate":
		reference, err := catalog.LoadReference(data.Files)
		if err != nil {
			return err
		}
		fmt.Printf("Bundled data is valid: %d vehicles.\n", len(reference.Build().Vehicles))
		return nil
	case "healthcheck":
		return healthcheck(ctx, arguments)
	case "version":
		fmt.Println(version)
		return nil
	default:
		fmt.Fprint(os.Stderr, usage)
		return fmt.Errorf("unknown command %q", command)
	}
}

type options struct {
	address string
	dataDir string
}

func parseOptions(name string, arguments []string) (options, error) {
	var parsed options
	flags := flag.NewFlagSet(name, flag.ContinueOnError)
	flags.Usage = func() {
		_, _ = fmt.Fprint(flags.Output(), usage, "\nOptions:\n")
		flags.PrintDefaults()
	}
	flags.StringVar(&parsed.address, "address", envOr("GTA6_GUIDE_ADDRESS", defaultAddress), "address to listen on")
	flags.StringVar(&parsed.dataDir, "data-dir", envOr("GTA6_GUIDE_DATA_DIR", defaultDataDir), "folder for field notes and imports")
	return parsed, flags.Parse(arguments)
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func serve(ctx context.Context, arguments []string) error {
	parsed, err := parseOptions("serve", arguments)
	if err != nil {
		return err
	}
	reference, err := catalog.LoadReference(data.Files)
	if err != nil {
		return err
	}
	notes, err := fieldnotes.Open(parsed.dataDir)
	if err != nil {
		return fmt.Errorf("opening field notes: %w", err)
	}
	pictures, err := photos.Open(parsed.dataDir)
	if err != nil {
		return fmt.Errorf("opening the picture folder: %w", err)
	}
	imported, err := loadImport(reference.Schema, filepath.Join(parsed.dataDir, importFile))
	if err != nil {
		return err
	}
	website, err := web.Files()
	if err != nil {
		return err
	}
	if _, err := fs.Stat(website, "index.html"); err != nil {
		slog.Warn("website is not built; only the API is available")
	}

	application := httpserver.Server{
		Reference: reference, Imported: imported, Notes: notes, Photos: pictures, Website: website, Version: version,
	}
	server := &http.Server{
		Handler:           application.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	listener, err := net.Listen("tcp", parsed.address)
	if err != nil {
		return err
	}
	slog.Info("server started", "version", version, "url", localURL(listener.Addr()), "dataDir", parsed.dataDir)

	stopped := make(chan error, 1)
	go func() { stopped <- server.Serve(listener) }()
	select {
	case err := <-stopped:
		return err
	case <-ctx.Done():
		slog.Info("shutting down")
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

func localURL(address net.Addr) string {
	_, port, err := net.SplitHostPort(address.String())
	if err != nil {
		return address.String()
	}
	return "http://localhost:" + port
}

func loadImport(schema catalog.Schema, path string) ([]vehicle.Layer, error) {
	content, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var layer vehicle.Layer
	if err := json.Unmarshal(content, &layer); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	if err := schema.ValidateLayer(layer); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return []vehicle.Layer{layer}, nil
}

func importData(ctx context.Context, arguments []string) error {
	if len(arguments) == 0 {
		return errors.New("choose what to import: vice-city, fandom, gta-atlas, leonidapedia, or leonidapedia-models")
	}
	parsed, err := parseOptions("import", arguments[1:])
	if err != nil {
		return err
	}
	var layer vehicle.Layer
	var path string
	switch arguments[0] {
	case "vice-city":
		key := os.Getenv(viceCityKeyName)
		if key == "" {
			return fmt.Errorf("set %s to your vice-city.app Developer key", viceCityKeyName)
		}
		path = filepath.Join(parsed.dataDir, importFile)
		layer, err = importer.ViceCity(ctx, key)
	case "fandom":
		path = bundledSource("fandom.json")
		layer, err = importer.Fandom(ctx)
	case "gta-atlas":
		path = bundledSource("gta-atlas.json")
		layer, err = importer.GTAAtlas(ctx)
	case "leonidapedia":
		path = bundledSource("leonidapedia.json")
		layer, err = importer.LeonidaPedia(ctx)
	case "leonidapedia-models":
		path = bundledSource("leonidapedia-models.json")
		layer, err = importer.PediaModels(ctx)
	default:
		return fmt.Errorf("unknown source %q", arguments[0])
	}
	if err != nil {
		return err
	}

	reference, err := catalog.LoadReference(data.Files)
	if err != nil {
		return err
	}
	if err := reference.Schema.ValidateLayer(layer); err != nil {
		return fmt.Errorf("the downloaded data is not usable: %w", err)
	}
	content, err := json.MarshalIndent(layer, "", "    ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		return err
	}
	if err := os.WriteFile(path, append(content, '\n'), 0o600); err != nil {
		return err
	}
	fmt.Printf("Saved %d vehicles to %s. Restart the server to use them.\n", len(layer.Vehicles), path)
	return nil
}

func bundledSource(name string) string {
	return filepath.Join("data", "sources", name)
}

func healthcheck(ctx context.Context, arguments []string) error {
	parsed, err := parseOptions("healthcheck", arguments)
	if err != nil {
		return err
	}
	_, port, err := net.SplitHostPort(parsed.address)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:"+port+"/healthz", nil)
	if err != nil {
		return err
	}
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("server returned %s", response.Status)
	}
	return nil
}
