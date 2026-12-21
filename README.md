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
           Fix: draw the 26 icons as SVG paths. Saves about 637 KB.
```

## How it works

deadwood reads the output of `expo export --source-maps`: the bundles, their
source maps and the assets. It needs no native build, no network and no AI.
The same export always gives the same result, so you can run it in CI.

## Status

deadwood is in development, and it isn't on npm yet. Watch this repository
for the first release.

## Contributing

Each check is a rule in one file, with a small test fixture. A guide to
write a rule comes with the rule API.

## License

MIT
