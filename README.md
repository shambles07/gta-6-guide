# GTA 6 vehicle guide

A self-hosted website that shows the best GTA 6 cars to steal and sell for your chapter and unlocks. It also has a
vehicle table with photos and filters, a list of the parts each vehicle type takes, and a place to record what only the
game can tell you.

This is an unofficial fan project. It is not affiliated with Rockstar Games or Take-Two Interactive.

## Run it

With Docker:

```bash
docker compose up -d --build
```

Or download the executable for your system from the
[releases page](https://github.com/shambles07/gta-6-guide/releases) and run it. Then open <http://localhost:8988>.
To use it on your phone, replace `localhost` with your computer's network address.

There are no logins, so keep it on a network you trust.

| Option | Environment variable | Default |
|---|---|---|
| `-address` | `GTA6_GUIDE_ADDRESS` | `:8988` |
| `-data-dir` | `GTA6_GUIDE_DATA_DIR` | `local-data` (`/data` in Docker) |

The data folder holds your field notes, screenshots, and imports. Back it up.

The server downloads each vehicle photo from LeonidaPedia the first time it is viewed and keeps it in the data folder.
Without internet access, photos that aren't there yet show a placeholder. Everything else works offline.

## Add prices and stats

The bundled list covers about 550 vehicles, including one-off standouts. Most standard cars have a sell value, ratings,
likely spawn areas, and the parts that fit them. [data/README.md](data/README.md) explains where each value comes from,
how it was checked, and what is still missing. The main gap is stats after upgrades. There are two ways to add more:

- **Field notes:** record what you see in-game. The site updates straight away.
- **vice-city.app import:** needs a paid [Developer key](https://vice-city.app/developers). Put
  `VICE_CITY_API_KEY=your-key` in a `.env` file, then run:

  ```bash
  docker compose run --rm guide import vice-city
  ```

  ```bash
  docker compose restart guide
  ```

  The import stays in your data folder. Its terms do not allow republishing exports as they are, so do not commit it.

The importer follows the API's published documentation but has not been run with a real Developer key yet.

## Share your research

Choose **Export for the repository** in Field notes and save the file as `data/sources/field-notes.json`. The next
build ships it to everyone.

## Develop

You need Go 1.27, Node.js 22, and Docker for image builds. Run `make help` to list the commands.

For live reloading, run the server and the website separately:

```bash
go run ./cmd/gta-6-guide
```

```bash
cd web && npm install && npm run dev
```

| Folder | Contents |
|---|---|
| `cmd/gta-6-guide` | Command-line entry point |
| `internal` | Catalog merging, field notes, photos, HTTP server, and importers |
| `data` | Vehicle data and unlock rules. See [data/README.md](data/README.md) |
| `web` | React website, embedded in the executable |

See [docs/release-protocol.md](docs/release-protocol.md) for how changes are made and released.
