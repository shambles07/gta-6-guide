// Package web embeds the compiled website.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// Files returns the compiled website. It is empty until the frontend is built.
func Files() (fs.FS, error) {
	return fs.Sub(dist, "dist")
}
