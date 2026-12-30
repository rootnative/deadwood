# test-code

A test file that the app ships.

A screen can pull a test, a mock or a Storybook story into the web build
through a single import. The browser then downloads that file and the code
it uses.

```text
test-code  93 KB  Button.stories.tsx: a test file in the web build
                  App.tsx → src/gallery.ts
                  Fix: Remove the import of src/Button.stories.tsx from src/gallery.ts. Saves about 93 KB.
                  https://rootnative.org/deadwood/rules/test-code/
```

deadwood looks for files of the app whose names contain `.test.`, `.spec.`
or `.stories.`. It also checks files in a folder named `__tests__` or
`__mocks__`. A screen named `test.tsx` or `latest.tsx` can stay.

## How to fix it

Open the last file in the import chain. In this example, remove the import
of `Button.stories.tsx` from `src/gallery.ts`. If the gallery needs the
button, import the component from `Button.tsx` directly.

When the router picks up a test as a screen, move the test out of the
routes folder. If several files match, check the list in `data.files` with
`--json` and remove each test import from the release. Export the app again
and run deadwood to check the result.

## How deadwood counts the saving

deadwood gives one finding for all the matching files. The size covers
those files together. To measure the saving, deadwood removes them in one
step and compresses the bundles again. This counts a fixture shared by two
tests once and keeps code and assets that the rest of the app uses.

The finding appears when the combined saving is at least 1 KB after gzip.

## Limits

- This rule checks web exports only. It skips files in npm packages.
- A path can tell you where to look. Check that the app can run without
  the file before removing an import.
- The chain shows one app file that imports a match. When deadwood finds
  no such import, it shows the chain to a matching file instead.

## JSON output

| Field | What it is |
| --- | --- |
| `files` | The paths of the matching files the app loads, in alphabetical order |
