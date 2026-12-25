// Package data embeds the reference data shipped with every build.
package data

import "embed"

// Files holds the bundled JSON documents.
//
//go:embed *.json sources/*.json
var Files embed.FS
