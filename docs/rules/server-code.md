# server-code

The React server renderer in the browser.

An import of `renderToStaticMarkup` from `react-dom/server` can put the
server renderer in the web bundle. If the renderer ships in the initial
bundle, every visitor downloads it, even if only one screen uses it to
prepare an email.

```text
server-code  59 KB  react-dom/server: the browser loads the server renderer of React
                    test-app/index.js → test-app/App.tsx → react-dom
                    Fix: Make the HTML in an API route or at build time. Saves about 59 KB.
                    https://rootnative.org/deadwood/rules/server-code/
```

## How to fix it

For a fixed template, generate the HTML when you build the app. For an
email that depends on a request, render it in the API route that sends it.
Remove the import from every file that runs in the browser. Keep the
client renderer that mounts the app.

## How deadwood counts the saving

deadwood removes just the `react-dom/server.browser.js` entry from the
import graph and measures what disappears after gzip. This includes code
used only by the server renderer. Shared dependencies stay in the bundle.

## Limits

The rule also reports lazy imports such as `await import('react-dom/server')`.
If only one screen loads that chunk, visitors download it only when they
open that screen. The rule misses `react-dom/static`, which loads the
same renderer code.

This rule checks web exports only. It skips savings below 1 KB after gzip.
It also skips a renderer that a package imports or that runs as an entry
point. Removing the app's import in either case would leave the renderer
in the export. If your app needs to make HTML offline, you may want to
keep the import.

## JSON output

| Field | What it is |
| --- | --- |
| `importers` | App files that import the renderer, sorted by path |
