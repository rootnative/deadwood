# Read the report

This page explains each part of the report.

The samples are from the
[test app](https://github.com/rootnative/deadwood/tree/main/test-app) of
deadwood, a small app with dead weight that we put there. All the sizes are
after gzip, and a KB is 1,024 bytes.

## Total and pages

```text
web export, sizes after gzip

Total  1,336 KB  2 bundles 280 KB, 5 assets 1,056 KB

Pages
  1,066 KB  index.html  HTML 0.6 KB, 1 script 279 KB, 2 fonts 786 KB
```

**Total** is the size of all the bundles, and of the assets that your code
uses.

**Pages** gives what a browser loads for each HTML page: the HTML, the scripts
and the fonts. It lists the 10 heaviest pages. Images aren't in this number. An
export for iOS or Android has no pages.

## Findings

A finding is something that your app ships but doesn't need:

```text
  icon-font        581 KB  MaterialDesignIcons.ttf: the app draws 1 of 7,448 glyphs
                           test-app/index.js → test-app/App.tsx → @react-native-vector-icons/material-design-icons
                           Fix: Draw the icon as an SVG path. Saves about 634 KB.
                           https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md
```

| Line | What it gives |
| --- | --- |
| 1 | The rule, the size now, and what is wrong |
| 2 | The import chain: the files from the start of your app to the import that brings the subject in |
| 3 | The fix, and what your app saves with it |
| 4 | The page of the rule |

The saving can be larger than the size. Here, the fix removes the font, and
also the glyph map and the code that only the icon set uses. To get the saving
of code, deadwood compresses the bundle with and without that code.

One fix can solve two problems. Then deadwood shows only the finding with the
larger saving. So make the first fix, export the app again, and look at the
new report.

When there is no finding, the report says so:

```text
No findings from 8 rules.
```

## Heaviest

```text
Heaviest: 5 of 27
  581 KB  43.5%  asset    MaterialDesignIcons.ttf
                          test-app/index.js → test-app/App.tsx → @react-native-vector-icons/material-design-icons
  264 KB  19.8%  asset    photo.png
                          test-app/index.js → test-app/App.tsx → test-app/generated/photo.png
  205 KB  15.3%  asset    Ionicons.ttf
                          test-app/index.js → test-app/App.tsx → @expo/vector-icons
   74 KB   5.6%  package  react-dom (4 modules)
                          test-app/index.js → expo → react-dom
   66 KB   5.0%  package  @react-native-vector-icons/material-design-icons (3 modules)
                          test-app/index.js → test-app/App.tsx → @react-native-vector-icons/material-design-icons
```

This list has the packages, the assets and your own code, with the largest
first. It isn't a list of problems: your app needs most of these items. Use it
to find weight that no rule knows. The import chain shows where an item comes
from.

The size of a package is its share of the bundle after gzip. So it can differ
from the saving of a finding. Your own code is one item with the name "your
code".

## The budget

With `--budget`, the last line compares the heaviest page with your limit:

```text
Over the budget by 166 KB: index.html is 1,066 KB, and the budget is 900 KB.
```

[Run it in CI](ci.md) shows how to use it.

## "deadwood could not read all of the export"

When this line is in the report, deadwood skipped a part of the export, and
the lines below it say which part. The report can then miss something. Please
[open an issue](https://github.com/rootnative/deadwood/issues) with these
lines and your Expo SDK.
