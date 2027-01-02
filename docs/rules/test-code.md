# test-code

A test file that the app ships.

A screen can import a test, a mock or a Storybook story. The router can
also pick up a test in the `app` folder as a screen. In both cases the app
ships the file and the code it uses.

```text
test-code  0.1 KB  Button.stories.tsx: a test file in the app
                   App.tsx → src/gallery.ts
                   Fix: Remove the import of src/Button.stories.tsx from src/gallery.ts. Saves about 94 KB.
                   https://rootnative.org/deadwood/rules/test-code/
```

The story itself takes up 116 bytes after gzip. Removing it also drops a
library that only the story uses, saving 93.6 KB in all. The report rounds
both numbers.

On the web, iOS and Android, deadwood checks JavaScript and TypeScript
files of the app whose names contain `.test.`, `.spec.` or `.stories.`.
For example, `Button.spec.web.tsx` matches and `openapi.spec.json` does
not. In a folder named `__tests__` or `__mocks__`, any file can match.

## How to fix it

When an app file imports a test or story, the chain ends at the file to
edit. In the example, remove the import of `Button.stories.tsx` from
`src/gallery.ts`. If the gallery needs the button, import the component
from `Button.tsx` directly.

When only the router loads a test, the chain ends at the test itself.
Move it out of the `app` folder so the router stops treating it as a screen.

A file of the app can also load stories with `require.context`, as a Storybook
setup does. The chain then ends at the file that makes the call. Remove the
call, or load that file only in a development build. When the file makes more
than one of these calls, the fix gives the number of calls.

When the call also loads files that the app needs, keep it. Change its filter
so that it leaves out the test files:

```ts
require.context('./components', true, /^(?!.*\.(test|spec|stories)\.).*\.tsx$/)
```

If the app has both imports and test routes, do both steps. Check
`data.files` with `--json` for all the matching files. Export the app
again and run deadwood to check the result.

## How deadwood counts the saving

deadwood gives one finding for all the matching files. The size covers
those files together. To measure the saving, deadwood removes them in one
step and compresses the bundles again. This counts a fixture shared by two
tests once and keeps code and assets that the rest of the app uses.

The finding appears when the combined saving is at least 1 KB after gzip.

## Limits

- The rule skips files in npm packages.
- A path can tell you where to look. Check that the app can run without
  the file before removing an import.
- The chain shows one app file that imports a match. When deadwood finds
  no such import, it shows the chain to a matching file instead.

## JSON output

| Field | What it is |
| --- | --- |
| `files` | The paths of the matching files the app loads, in alphabetical order |
