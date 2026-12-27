# @rootnative/deadwood

Chop the dead code to make the codebase eco friendly.

deadwood finds the code and assets that a React Native or Expo app ships but
doesn't use. For each finding, it tells you what it is, which import brings it
in, how to cut it, and how much you save.

deadwood is in alpha. The output and the options can change between versions.

## What you need

- Node.js 22.13 or later.
- An app that you can export with the Expo CLI (`npx expo export`). We test
  deadwood with Expo SDK 57, 58 and 59. It can't read the output of
  `npx react-native bundle` yet.

## Check your app

1. Make an export with source maps:

   ```bash
   # Web
   npx expo export --platform web --source-maps

   # iOS or Android
   npx expo export --platform android --source-maps --no-bytecode
   ```

2. Run deadwood on the export:

   ```bash
   npx @rootnative/deadwood check dist
   ```

```text
Findings: 1
  icon-font  581 KB  MaterialDesignIcons.ttf: the app draws 26 of 7,448 glyphs
                     app/_layout.tsx → components/icon.tsx → @react-native-vector-icons/material-design-icons
                     Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.
                     https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md
```

deadwood only reads the export. It changes no file, needs no network, and
sends nothing.

Read the page of the rule before you remove something. It lists what the rule
can't see, such as an icon name that your code makes at run time.

The sizes are after gzip. On iOS and Android, they are from before Hermes
compiles the code, so they aren't the download size of the app.

## Options

| Option | What it does |
| --- | --- |
| `--top <number>` | Lists this number of the heaviest items. The default is 10. |
| `--platform <name>` | Reads `web`, `ios` or `android`. You need it only when the folder has more than one of them. |
| `--json` | Prints the report as JSON for a program or an AI agent. |
| `--budget <size>` | Gives exit code 1 when the heaviest page is above this size, such as `900kb` or `1.5mb`. An export with no page uses the total. |

| Exit code | Meaning |
| --- | --- |
| 0 | The command was successful. A finding doesn't change the exit code. |
| 1 | The export is over the budget. |
| 2 | The command line is wrong, or deadwood can't read the export. |

## Rules

| Rule | Finds |
| --- | --- |
| [`icon-font`](https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md) | An icon font where the app draws a few of the glyphs |
| [`duplicate-asset`](https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-asset.md) | One file in the export two or more times, under other names |
| [`duplicate-package`](https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-package.md) | One package in the export two or more times |
| [`whole-library`](https://github.com/rootnative/deadwood/blob/main/docs/rules/whole-library.md) | A whole library where the app imports a few of its exports |
| [`large-json`](https://github.com/rootnative/deadwood/blob/main/docs/rules/large-json.md) | A large JSON module that the app loads at start |
| [`large-asset`](https://github.com/rootnative/deadwood/blob/main/docs/rules/large-asset.md) | A large image that the app can make smaller |
| [`locale-data`](https://github.com/rootnative/deadwood/blob/main/docs/rules/locale-data.md) | The locales of a library that the app doesn’t use |
| [`polyfill`](https://github.com/rootnative/deadwood/blob/main/docs/rules/polyfill.md) | A polyfill of a feature that the platform has |

## Tell us what is wrong

Is a finding wrong, or does deadwood miss something?
[Open an issue](https://github.com/rootnative/deadwood/issues) with the
finding, your Expo SDK and the platform. Lines that start with "deadwood could
not read" help too.

The report shows file paths and package names of your app. Remove the private
ones before you post it.

## License

MIT
