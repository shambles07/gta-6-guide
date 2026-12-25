# Vehicle data

Everything here is checked by `go run ./cmd/gta-6-guide validate` and built into the executable.

| File | Contents |
|---|---|
| `fields.json` | Every vehicle attribute. The table, filters, and forms are built from it |
| `modification-types.json` | The modification types to research |
| `progression.json` | Chapters and what unlocks selling and stealing |
| `map-providers.json` | External maps linked from each vehicle |
| `sources/*.json` | Vehicle facts, one file per source |

## How sources combine

The first source with a value wins, and the site shows where others disagree:

1. Your field notes on this server
2. `field-notes.json`, exported from the site
3. `hand-checked-gtabase.json`, `hand-checked-gtadb.json`, then `hand-checked-vice-city.json`
4. `fandom.json`
5. Your vice-city.app import

A missing value means unknown. Never fill one in with a guess.

## Licences

`fandom.json` is adapted from the [GTA Wiki on Fandom](https://gta.fandom.com/wiki/Vehicles_in_GTA_VI) and is
available under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Each record links to its article.
Names were reordered and only facts were kept. Refresh it with `go run ./cmd/gta-6-guide import fandom`.

The hand-checked files hold a few individual facts, each with a link. GTABase prohibits copying its database, so do
not add to these files in bulk.
