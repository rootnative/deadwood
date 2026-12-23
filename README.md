# deadwood

Chop the dead code to make the codebase eco friendly.

deadwood finds the code and assets that a React Native or Expo app ships but
doesn't use. For each finding, it tells you:

- what it is, and its size,
- which import in your code pulls it in,
- how to cut it, and how much you save.

```text
icon-font  581 KB  MaterialDesignIcons.ttf: the app draws 26 of 7,448 glyphs
                   app/_layout.tsx → @react-native-vector-icons/material-design-icons
                   Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.
                   https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md
```

The saving can be larger than the finding. Here, the fix removes the font,
and also the glyph map and the code that only the icon set uses.

## How it works

deadwood reads the output of `expo export --source-maps`: the bundles, their
source maps and the assets. It needs no native build, no network and no AI.
The same export always gives the same result, so you can run it in CI.

## Usage

Make an export of the web app with source maps. Then run `check` on its
folder:

```bash
npx expo export --platform web --source-maps
deadwood check dist --top 3
```

```text
web export, sizes after gzip

Total  1,272 KB  7 bundles 682 KB, 13 assets 590 KB

Pages
  1,283 KB  index.html     HTML 24 KB, 5 scripts 678 KB, 1 font 581 KB
  1,248 KB  settings.html  HTML 11 KB, 5 scripts 656 KB, 1 font 581 KB

Findings: 1
  icon-font  581 KB  MaterialDesignIcons.ttf: the app draws 26 of 7,448 glyphs
                     app/_layout.tsx → components/icon.tsx → @react-native-vector-icons/material-design-icons
                     Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.
                     https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md

Heaviest: 3 of 52
  581 KB  45.7%  asset    MaterialDesignIcons.ttf
                          app/_layout.tsx → components/icon.tsx → @react-native-vector-icons/material-design-icons
  151 KB  11.8%  package  react-native-reanimated (283 modules)
                          app/_layout.tsx → react-native-reanimated
  124 KB   9.8%  package  expo-router (391 modules)
```

- **Total** is the size of all the bundles, and of the assets that the
  code uses.
- **Pages** gives what a browser loads for each HTML page: the HTML, the
  scripts and the fonts.
- **Findings** gives what the app ships but doesn't use. Each finding has
  its import chain, the fix, the saving and a link to the page of its rule.
- **Heaviest** lists the packages, the assets and your code by size. The
  line below an item is its import chain: it starts at the file of your
  app that brings the item into the export.

| Option | What it does |
| --- | --- |
| `--top <number>` | Lists this number of the heaviest items. The default is 10. deadwood always prints all the findings. |
| `--json` | Prints the report as JSON for a program or an AI agent. The sizes are in bytes, and the JSON has all the findings and all the items. |
| `--budget <size>` | Gives exit code 1 when the heaviest page is above this size after gzip, such as `900kb` or `1.5mb`. For an export with no HTML page, the size is the total. |

Use `--budget` to stop a CI job when a page becomes too heavy:

```bash
deadwood check dist --budget 900kb
```

```text
Over the budget by 383 KB: index.html is 1,283 KB, and the budget is 900 KB.
```

| Exit code | Meaning |
| --- | --- |
| 0 | The command was successful. |
| 1 | The export is over the budget. A finding doesn't change the exit code. |
| 2 | The command line is wrong, or the folder has no export with source maps. |

## Rules

| Rule | Finds |
| --- | --- |
| [`icon-font`](docs/rules/icon-font.md) | An icon font where the app draws a few of the glyphs |
| [`duplicate-asset`](docs/rules/duplicate-asset.md) | One file in the export two or more times, under other names |
| [`duplicate-package`](docs/rules/duplicate-package.md) | One package in the export two or more times |
| [`whole-library`](docs/rules/whole-library.md) | A whole library where the app imports a few of its exports |
| [`large-json`](docs/rules/large-json.md) | A large JSON module that the app loads at start |
| [`large-asset`](docs/rules/large-asset.md) | A large image that the app can make smaller |
| [`locale-data`](docs/rules/locale-data.md) | The locales of a library that the app doesn’t use |
| [`polyfill`](docs/rules/polyfill.md) | A polyfill of a feature that the platform has |

## Status

deadwood is in development, and it isn't on npm yet. `check` reads a web
export, runs the rules and lists what is heavy. More rules, and the
exports for iOS and Android, come next. Watch this repository for the
first release.

To try it now, build it from the source:

```bash
git clone https://github.com/rootnative/deadwood.git
cd deadwood
pnpm install
pnpm run build
node packages/deadwood/dist/bin.js check <path to your dist folder>
```

## Contributing

Each check is a rule: one file in `packages/deadwood/src/rules/`, its tests
next to it, and its page in `docs/rules/`. The tests make a small export
in memory, so you don't need an app to test a rule. A guide to write a rule
comes later.

## License

MIT
