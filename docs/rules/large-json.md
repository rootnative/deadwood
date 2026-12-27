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
- In a web export with no HTML page, all of the bundles.
- On iOS and Android, the one bundle of the app. It also has the modules
  that you load with `import()`.

The glyph map of an icon font doesn't count: the font needs it at start. See
[`icon-font`](icon-font.md).

## How to fix it

Do one of these:

- On the web, import the file where the app needs it, with `import()`.
  Metro then puts it in a bundle of its own, which loads on demand. On iOS
  and Android, this doesn't help: the file stays in the one bundle.
- Put the file in a folder that the server sends as it is, and load it
  with `fetch()`.
- Keep only the part of the data that the first screen needs in the
  bundle.

## How deadwood counts the saving

The saving is what the module adds to its bundle after gzip. deadwood
compresses the bundle with the module and without it. The saving comes off
the first load. The app still loads the data
when it needs it.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `bundle` | The bundle file that has the module |
| `pages` | The HTML pages that load the bundle, in order. Empty for an export with no page |
