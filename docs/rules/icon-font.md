# icon-font

An icon font where the app draws a few of the glyphs.

An icon font ships all of its glyphs. `MaterialDesignIcons.ttf` has 7,448
glyphs and is 581 KB after gzip. When your app draws 26 of them, it ships
the other 7,422 for nothing.

```text
icon-font  581 KB  MaterialDesignIcons.ttf: the app draws 26 of 7,448 glyphs
                   app/_layout.tsx → @react-native-vector-icons/material-design-icons
                   Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.
                   https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md
```

deadwood reports an icon font when all of these are true:

- A module imports the font and a glyph map: a JSON file with 50 or more
  names and code points. This module is the icon set.
- deadwood finds one or more glyph names in your code.
- The fix saves 10 KB or more after gzip.

## How to fix it

1. Get the SVG path of each icon that the finding lists. Most icon sets
   publish their paths. For Material Design Icons, the `@mdi/js` package
   exports each path as a string.
2. Draw each icon with `react-native-svg`, or with an `<svg>` element on
   the web.
3. Remove the import of the icon set.

On iOS and Android, an SVG path needs `react-native-svg`. When your app
doesn't have it yet, it adds its own weight, so the real saving is smaller.
deadwood doesn't count that weight.

Sometimes a library draws an icon of its own, such as a `close` icon on a
search field. The JSON output gives these names in `fromPackages`. Look for
an option of the library that takes your own icon.

A font with only the glyphs that you use is a second fix. It keeps the
glyph map in the bundle, so it saves less.

## How deadwood counts the saving

deadwood removes the icon set from the module graph. The saving is what
goes away with it: the font, the glyph map, and the code that only the set
uses. deadwood then takes off about 182 bytes after gzip for each SVG path
that you add.

## How deadwood finds the names

deadwood reads the source in the source maps of your code, and of each
package that imports the icon package. It counts a glyph name only in one
of these places:

- The value of a prop or a key with "icon" in its name: `icon="close"`,
  `leadingIcon={'menu'}`, `icon: 'home'`, `closeIcon ?? 'close'`,
  `ICONS[id] ?? 'close'`.
- The `name` or `source` prop of a component whose name ends in "icon" or
  "icons": `<Ionicons name="home" />`, `<TabBarIcon name="plus" />`.
- The values of an object or an array in a variable whose name ends in
  "icon" or "icons": `const TAB_ICONS = { feed: 'home' }`. Names such as
  `iconMap`, `iconNames` and `iconByType` count too.

A search of all the strings finds too many words that are also glyph
names, such as `close` in a button label.

## Limits

- deadwood can't see a name that your code makes at run time, such as
  ``name={`${kind}-outline`}``. Then the count is too low. When deadwood
  finds no name, it reports nothing.
- deadwood doesn't count the names in a table with another name, such as
  `const TABS = { feed: 'home' }`. Compare the list with your code before
  you remove the font.
- When two icon sets have the same glyph name, deadwood counts the name
  for both sets.
- deadwood needs the source in the source maps. `expo export
  --source-maps` puts it there.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `glyphs` | The number of glyphs in the glyph map |
| `names` | The glyph names that deadwood found, in order |
| `fromPackages` | For each package, the names that only that package uses |
