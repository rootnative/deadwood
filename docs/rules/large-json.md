# large-json

A large JSON module that the app loads at start.

Metro puts each imported JSON file in the bundle as code. When the file is
large, the app downloads and parses it before it shows the first screen,
even when it needs the data later.

```text
large-json  31 KB  countries.json: a JSON module that the app loads at start
                   app/_layout.tsx → app/data/countries.json
                   Fix: Load it when the app needs it, with import() or fetch(). Saves about 31 KB.
                   https://github.com/rootnative/deadwood/blob/main/docs/rules/large-json.md
```

deadwood reports a JSON module over 20 KB after gzip in a bundle of the
first load:

- On the web, a bundle that an HTML page loads with a script tag. A route
  bundle that loads later doesn't count.
- In an export with no HTML page, all of the bundles.

## How to fix it

Do one of these:

- Import the file where the app needs it, with `import()`. Metro then puts
  it in a bundle of its own, which loads on demand.
- Put the file in a folder that the server sends as it is, and load it
  with `fetch()`.
- Keep only the part of the data that the first screen needs in the
  bundle.

## How deadwood counts the saving

The saving is the size of the module after gzip: a share of the gzip size
of its bundle. It comes off the first load. The app still loads the data
when it needs it.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `bundle` | The bundle file that has the module |
| `pages` | The HTML pages that load the bundle, in order. Empty for an export with no page |
