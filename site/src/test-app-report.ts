// The real output for the web export of test-app/, with `--top 3`. Make it again
// when the output of the CLI or the test app changes.
export const REPORT = `web export, sizes after gzip

Total  1,336 KB  2 bundles 280 KB, 5 assets 1,056 KB

Pages
  1,066 KB  index.html  HTML 0.6 KB, 1 script 279 KB, 2 fonts 786 KB

Findings: 5
  icon-font        581 KB  MaterialDesignIcons.ttf: the app draws 1 of 7,448 glyphs
                           test-app/index.js → test-app/App.tsx → @react-native-vector-icons/material-design-icons
                           Fix: Draw the icon as an SVG path. Saves about 634 KB.
                           https://rootnative.org/deadwood/rules/icon-font/
  icon-font        205 KB  Ionicons.ttf: the app draws 1 of 1,357 glyphs
                           test-app/index.js → test-app/App.tsx → @expo/vector-icons
                           Fix: Draw the icon as an SVG path. Saves about 216 KB.
                           https://rootnative.org/deadwood/rules/icon-font/
  large-json        96 KB  table.json: a JSON module that the app loads at start
                           test-app/index.js → test-app/App.tsx → test-app/generated/table.json
                           Fix: Load it when the app needs it, with import() or fetch(). Saves about 96 KB.
                           https://rootnative.org/deadwood/rules/large-json/
  large-asset      264 KB  photo.png: an image of 300 × 300 px
                           test-app/index.js → test-app/App.tsx → test-app/generated/photo.png
                           Fix: Convert it to WebP. Saves about 66 KB.
                           https://rootnative.org/deadwood/rules/large-asset/
  duplicate-asset  3.1 KB  logo.png: the same file is also at generated/b/logo.png
                           test-app/index.js → test-app/App.tsx → test-app/generated/b/logo.png
                           Fix: Import the file from one place. Saves about 3.1 KB.
                           https://rootnative.org/deadwood/rules/duplicate-asset/

Heaviest: 3 of 27
  581 KB  43.5%  asset    MaterialDesignIcons.ttf
                          test-app/index.js → test-app/App.tsx → @react-native-vector-icons/material-design-icons
  264 KB  19.8%  asset    photo.png
                          test-app/index.js → test-app/App.tsx → test-app/generated/photo.png
  205 KB  15.3%  asset    Ionicons.ttf
                          test-app/index.js → test-app/App.tsx → @expo/vector-icons`
