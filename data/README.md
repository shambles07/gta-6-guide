# Vehicle data

Everything here is checked by `go run ./cmd/gta-6-guide validate` and built into the executable.

| File | Contents |
|---|---|
| `fields.json` | Every vehicle attribute. The table, filters, and forms are built from it |
| `modification-types.json` | The modification types to research |
| `progression.json` | Chapters and what unlocks selling and stealing |
| `workshops.json` | Mod shops, and upgrades sold for many vehicles |
| `map-providers.json` | External maps linked from each vehicle |
| `sources/*.json` | Vehicle facts, one file per source |

## How sources combine

The first source with a value wins, and the site shows where others disagree:

1. Your field notes on this server
2. `field-notes.json`, exported from the site
3. `hand-checked-gtabase.json`, `hand-checked-gtadb.json`, then `hand-checked-vice-city.json`
4. `leonidapedia.json`
5. `fandom.json`
6. `gta-atlas.json`, which only adds facts to vehicles listed above
7. Your vice-city.app import
8. `leonidapedia-models.json`, which only adds photos, seats, doors, and sizes to vehicles listed above

A missing value means unknown. Never fill one in with a guess.

## How the values were checked

`leonidapedia.json` holds values decoded from the game's own files. On 2026-12-25 they were compared with GTA Atlas,
whose figures come mostly from GTABase, and with the wiki:

| Value | Agree |
| --- | --- |
| Registration fee | 55 of 55 |
| Sell value | 54 of 57 |
| Performance ratings | 316 of 325 |
| Manufacturer | 233 of 233 |
| Model year | 70 of 70 |
| Weight | 19 of 20 |
| Gears | 18 of 19 |

The site marks every remaining disagreement with an asterisk and shows both values.

These values need care:

- **Sell value** is the game's figure plus 10%, because that matches the published prices. `baseSellValue` is the figure
  without the bonus.
- **Security** comes from the wording of the game's vehicle descriptions. It hints at the tracker but does not prove
  it, so the best cars view says "likely".
- **Gearing limit** is the speed at which the top gear runs out, not a measured top speed. **Estimated power** is
  worked out from the handling data.
- **Spawn areas** are where traffic should most often include the vehicle. The decoded spawn data is incomplete.
- **Modifications** cover parts made for one vehicle. A part counts only when two separate identifiers both match the
  vehicle. Stock parts don't count as an option. "No" is used only where every part of that type was matched to a
  vehicle.
- **Seats and doors** from `leonidapedia-models.json` are counted from the named parts of each vehicle's 3D model, and
  the sizes are the model's own.
- **Upgrades in `workshops.json`** are sold for many vehicles, but the game files don't say which ones take them.

Still unknown for most vehicles: stats after upgrades, and whether engines, tires, lift kits, wheels, or liveries fit.

## Licences

`leonidapedia.json` contains facts from [LeonidaPedia's game data](https://leonidapedia.wiki/downloads/game-data). The
site invites people to use the data in their own projects but states no formal licence. Descriptions and other
writing are left out. Refresh it with `go run ./cmd/gta-6-guide import leonidapedia`.

`leonidapedia-models.json` holds facts measured from LeonidaPedia's 3D models, and links to its vehicle pictures. No
licence is stated for the pictures, so they aren't in this repository: each server downloads the ones it shows and
credits LeonidaPedia. Refresh it with `go run ./cmd/gta-6-guide import leonidapedia-models`.

`gta-atlas.json` is adapted from [GTA Atlas](https://atlasgta.com) and is available under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each record links to its page and gives the date GTA
Atlas last checked it. Only some fields were kept. Refresh it with `go run ./cmd/gta-6-guide import gta-atlas`.

`fandom.json` is adapted from the [GTA Wiki on Fandom](https://gta.fandom.com/wiki/Vehicles_in_GTA_VI) and is
available under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Each record links to its article.
Names were reordered and only facts were kept. Refresh it with `go run ./cmd/gta-6-guide import fandom`.

The hand-checked files hold a few individual facts, each with a link. GTABase prohibits copying its database, so do
not add to these files in bulk.
