<p align="center">
  <a href="https://rootnative.org/deadwood/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/brand/deadwood-mark-dark.svg" />
      <img src="assets/brand/deadwood-mark.png" alt="deadwood logo" width="112" height="112" />
    </picture>
  </a>
</p>

<h1 align="center">deadwood</h1>

<p align="center">Chop the dead code to make the codebase eco friendly.</p>

<p align="center">
  <a href="https://rootnative.org/deadwood/get-started/"><b>Get started</b></a>
  ·
  <a href="https://rootnative.org/deadwood/introduction/">Docs</a>
  ·
  <a href="https://www.npmjs.com/package/@rootnative/deadwood">npm</a>
  ·
  <a href="https://rootnative.org/deadwood/llms.txt">llms.txt</a>
</p>

deadwood finds the code and assets that a React Native or Expo app ships but
doesn't use. For each finding, it tells you:

- what it is, and its size,
- which import in your code pulls it in,
- how to cut it, and how much you save.

```text
icon-font  581 KB  MaterialDesignIcons.ttf: the app draws 26 of 7,448 glyphs
                   app/_layout.tsx → @react-native-vector-icons/material-design-icons
                   Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.
                   https://rootnative.org/deadwood/rules/icon-font/
```

The saving can be larger than the finding. Here, the fix removes the font,
and also the glyph map and the code that only the icon set uses.

## Try it

You need Node.js 22.13 or later, and an app that you can export with the Expo
CLI. We test deadwood with Expo SDK 57, 58 and 59. It can't read the output of
`npx react-native bundle` yet.

Run two commands in the folder of your app:

```bash
npx expo export --platform web --source-maps
npx @rootnative/deadwood check dist
```

For an app on a phone, the export needs one more option:
[iOS and Android](https://rootnative.org/deadwood/ios-and-android/) shows it.

## How it works

deadwood reads the output of `expo export --source-maps`: the bundles, their
source maps and the assets. It needs no native build, no network and no AI. It
changes no file. The same export always gives the same result, so you can run
it in CI.

## Docs

- [Get started](https://rootnative.org/deadwood/get-started/): the first export
  and the first fix
- [Read the report](https://rootnative.org/deadwood/read-the-report/): each part
  of the output
- [Run it in CI](https://rootnative.org/deadwood/ci/): a budget that stops a
  heavy change
- [Options](https://rootnative.org/deadwood/options/): the options, the exit
  codes and the error messages
- [JSON output](https://rootnative.org/deadwood/json-output/): the report for a
  program or an AI agent

## Rules

| Rule | Finds |
| --- | --- |
| [`icon-font`](https://rootnative.org/deadwood/rules/icon-font/) | An icon font where the app draws a few of the glyphs |
| [`duplicate-asset`](https://rootnative.org/deadwood/rules/duplicate-asset/) | One file in the export two or more times, under other names |
| [`duplicate-package`](https://rootnative.org/deadwood/rules/duplicate-package/) | One package in the export two or more times |
| [`whole-library`](https://rootnative.org/deadwood/rules/whole-library/) | A whole library where the app imports a few of its exports |
| [`large-json`](https://rootnative.org/deadwood/rules/large-json/) | A large JSON module that the app loads at start |
| [`large-asset`](https://rootnative.org/deadwood/rules/large-asset/) | A large image that the app can make smaller |
| [`locale-data`](https://rootnative.org/deadwood/rules/locale-data/) | The locales of a library that the app doesn’t use |
| [`polyfill`](https://rootnative.org/deadwood/rules/polyfill/) | A polyfill of a feature that the platform has |
| [`server-code`](https://rootnative.org/deadwood/rules/server-code/) | The React server renderer in the browser |
| [`test-code`](https://rootnative.org/deadwood/rules/test-code/) | A test file that the app ships |

## Status

deadwood is in alpha. The output and the options can change between versions.

Is a finding wrong, or does deadwood miss something?
[Open an issue](https://github.com/rootnative/deadwood/issues) with the
finding, your Expo SDK and the platform. The report shows file paths and
package names of your app, so remove the private ones first.

## Contributing

A new rule is a good first change: one file, its tests, and a page. You don't
need an app to write one.
[Write a rule](https://rootnative.org/deadwood/write-a-rule/) shows each step,
and [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the commands.

## License

MIT
