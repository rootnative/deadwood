# whole-library

A whole library where the app imports a few of its exports.

Many libraries have a barrel: an entry file that re-exports each part of the
library. Metro doesn't remove the exports that your app doesn't use, so an
import of one name from the barrel ships all of the library.

```text
whole-library  64 KB  ui-kit: the app imports 11 of its 70 exports
                      app/_layout.tsx → ui-kit
                      Fix: Import the 11 names from their own files, if the package has an entry for each, or turn on tree shaking in Expo. Saves about 53 KB.
                      https://github.com/rootnative/deadwood/blob/main/docs/rules/whole-library.md
```

deadwood reports a library when all of these are true:

- Its entry file re-exports 10 or more names from files of the package.
- Each import of the entry is a named import, such as
  `import { Button } from 'ui-kit'`.
- Only your code imports the entry. When another package imports it too, the
  entry stays in the app after you change your own imports.
- The app imports half of the names or fewer.
- The fix saves 10 KB or more after gzip.

## How to fix it

Do one of these:

- Import each name from its own file, when the package has an entry for
  it: `import { Button } from 'ui-kit/button'`. The `exports` field of the
  `package.json` of the library gives its entries.
- Turn on tree shaking in Expo. It removes the unused exports from a
  production bundle. See
  [Tree shaking and code removal](https://docs.expo.dev/guides/tree-shaking/).

`@expo/vector-icons` is a common case. An import of one icon set from its
entry ships the fonts of all the sets, about 2 MB:

```tsx
// Ships all the sets.
import { Feather } from '@expo/vector-icons'

// Ships only Feather.
import Feather from '@expo/vector-icons/Feather'
```

When the library has no entry for each name, ask the library to add them.

## How deadwood counts the saving

deadwood removes the entry file from the module graph, and keeps the file
of each name that the app imports. The saving is what goes away: the files
of the other names, and the code that only they use.

## How deadwood finds the names

deadwood reads the source in the source maps of the entry file, and of
each module that imports it. It maps each re-export to the file that it
names (`export { Button } from './button'`, `export * from './button'`, or
an import followed by `export { Button }`). It also reads the CommonJS form
that Babel gives these exports. It counts the named imports of
the library, but not the type imports.

## Limits

deadwood reports nothing when it can't see which names the app uses:

- an import of all names (`import * as Kit from 'ui-kit'`), a default
  import, `require('ui-kit')` or `import('ui-kit')`,
- a module that imports the entry through an alias, so that its source
  doesn't name the library,
- a name that deadwood can't map to a file, such as a name that the entry
  file defines itself,
- an entry file with `module.exports`, or at a subpath of the package
  (`ui-kit/icons`).

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `names` | The names that the app imports, in order |
| `exports` | The number of names that the entry file re-exports |
| `entry` | The path of the entry file |
| `keep` | The files of the names that the app imports: they stay |
