# polyfill

A polyfill of a feature that the platform has.

A polyfill adds a feature to a platform that doesn't have it. When the
platform has the feature, the polyfill is only weight.

```text
polyfill  3.1 KB  whatwg-fetch: a polyfill of fetch
                  app/_layout.tsx → whatwg-fetch
                  Fix: Remove the import of whatwg-fetch from the web build: all current browsers have fetch. If iOS or Android need it, import it in a .native.js file. Saves about 3.1 KB.
                  https://github.com/rootnative/deadwood/blob/main/docs/rules/polyfill.md
```

deadwood has a list of polyfill packages. Each row gives the feature, and
where the feature is built in:

- On the web: when MDN gives the feature as widely available in current
  browsers.
- On iOS and Android: when the list of features of Hermes names it. Hermes
  targets ES2015, so only the polyfills of ES2015 built-ins count there:
  `Promise`, `Object.assign`, `Symbol`, `Map` and `Set`.

deadwood reports a polyfill from the list when the platform of the export
has its feature, and the fix saves 1 KB or more after gzip. When React
Native or Expo imports the polyfill too, it stays in the export, so
deadwood reports nothing.

## How to fix it

- When your app imports the polyfill, remove the import.
- When only iOS and Android need it, such as `react-native-url-polyfill`,
  import it in a file that only native builds use, such as
  `polyfills.native.js`.
- When a library imports the polyfill, the chain names it. Update the
  library, or ask it to drop the polyfill.

## The list

| Feature | Packages | Web | iOS and Android |
| --- | --- | --- | --- |
| `Promise` | `promise`, `es6-promise`, `promise-polyfill` | Yes | Yes |
| `Object.assign` | `object-assign`, `object.assign` | Yes | Yes |
| `Symbol` | `es6-symbol` | Yes | Yes |
| `Map` | `es6-map` | Yes | Yes |
| `Set` | `es6-set` | Yes | Yes |
| `fetch` | `whatwg-fetch`, `unfetch` | Yes | No |
| `AbortController` | `abort-controller`, `abortcontroller-polyfill` | Yes | No |
| `TextEncoder` and `TextDecoder` | `fast-text-encoding`, `text-encoding` | Yes | No |
| `URLSearchParams` | `url-search-params-polyfill`, `@ungap/url-search-params` | Yes | No |
| `URL` | `react-native-url-polyfill`, `url-polyfill` | Yes | No |
| `Intl` | `intl` | Yes | No |
| `Intl.PluralRules` | `@formatjs/intl-pluralrules` | Yes | No |
| `Intl.RelativeTimeFormat` | `@formatjs/intl-relativetimeformat` | Yes | No |
| `Intl.ListFormat` | `@formatjs/intl-listformat` | Yes | No |
| `Intl.DisplayNames` | `@formatjs/intl-displaynames` | Yes | No |
| `Intl.Locale` | `@formatjs/intl-locale` | Yes | No |
| `Intl.getCanonicalLocales` | `@formatjs/intl-getcanonicallocales` | Yes | No |
| `requestAnimationFrame` | `raf` | Yes | No |
| `Array.prototype.includes` | `array-includes` | Yes | No |
| `Array.prototype.flat` | `array.prototype.flat` | Yes | No |
| `Array.prototype.flatMap` | `array.prototype.flatmap` | Yes | No |
| `Object.entries` | `object.entries` | Yes | No |
| `Object.values` | `object.values` | Yes | No |
| `String.prototype.padStart` | `string.prototype.padstart` | Yes | No |
| `String.prototype.padEnd` | `string.prototype.padend` | Yes | No |

"No" means that the source doesn't say that the platform has the feature,
not that it doesn't. The `source` field of a finding gives the page.

`core-js` and `regenerator-runtime` aren't in the list. Some parts of
`core-js` add features that a platform doesn't have yet. Compiled code can
call `regenerator-runtime`.

## How deadwood counts the saving

deadwood removes the polyfill package from the module graph. The saving is
what goes away: the package, and the code that only it uses.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `feature` | The feature that the polyfill adds |
| `source` | The page that says where the feature is built in |
| `importers` | The packages that import the polyfill, in order. `app` is your code |
