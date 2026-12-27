# Introduction

Find the code and assets that your app ships but doesn't use.

deadwood is a command-line tool for React Native and Expo apps. It reads an
export of your app, and lists the dead weight in it.

For each finding, it tells you:

- what it is, and its size,
- which import in your code pulls it in,
- how to cut it, and how much you save.

```text
icon-font  581 KB  MaterialDesignIcons.ttf: the app draws 26 of 7,448 glyphs
                   app/_layout.tsx → @react-native-vector-icons/material-design-icons
                   Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.
```

The saving can be larger than the finding. Here, the fix removes the font,
and also the glyph map and the code that only the icon set uses. The page of
the rule [`icon-font`](rules/icon-font.md) shows how to do it.

## Try it

You need Node.js 22.13 or later, and an app that you can export with the Expo
CLI. In the folder of your app, make an export with source maps. Then run
deadwood on it:

```bash
npx expo export --platform web --source-maps
npx @rootnative/deadwood check dist
```

For iOS or Android, also add `--no-bytecode` to the export. deadwood reads
JavaScript, and can't read Hermes bytecode:

```bash
npx expo export --platform android --source-maps --no-bytecode
npx @rootnative/deadwood check dist
```

deadwood only reads the export. It changes no file, needs no network, and
sends nothing.

## How it works

deadwood reads the bundles of the export, their source maps and the assets.
From them, it builds the graph of your app: each file, the files that it
imports, and its size after gzip. Then it runs its rules on that graph. Each
rule looks for one kind of dead weight.

It uses no AI. The same export always gives the same result, so you can run
it in CI.

## What it can't see

- **Native code**, such as `.so` files and pods. deadwood reads only the
  JavaScript and the assets.
- **The output of `npx react-native bundle`.** It reads only an export of the
  Expo CLI. We test it with Expo SDK 57, 58 and 59.
- **Source files that nothing imports.** They don't ship, so they add no
  weight to your app.

A rule can also miss something in your code, such as an icon name that your
code makes at run time. The page of each rule lists its limits. Read it before
you remove something.

## Status

deadwood is in alpha. The output and the options can change between versions.

Is a finding wrong, or does deadwood miss something?
[Open an issue](https://github.com/rootnative/deadwood/issues) with the
finding, your Expo SDK and the platform. The report shows file paths and
package names of your app, so remove the private ones first.
