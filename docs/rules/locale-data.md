# locale-data

The locales of a library that the app doesn’t use.

Date and `Intl` libraries keep the text and the formats of each language
in a locale file. An import of their locale index brings all of the
locales into the bundle, even when the app shows one or two languages.

```text
locale-data  48 KB  date-fns/locale: the export has 40 locales, and the app code names 2: de, en-GB
                    app/_layout.tsx → date-fns
                    Fix: Import only the locales that the app uses: de, en-GB. Saves about 45 KB.
                    https://rootnative.org/deadwood/rules/locale-data/
```

deadwood looks for a folder named `locale`, `locales`, `locale-data`,
`langs` or `i18n` in a package. Each file or folder in it with the name of
a locale (`de`, `pt-BR`, `zh_CN`) is one locale. For example, date-fns has
`locale/de/index.js` and more files in `locale/de/`, and dayjs has
`locale/de.js`. deadwood reports a folder with 5 or more locales, when the
fix saves 10 KB or more after gzip.

## How to fix it

Import each locale from its own file, in place of the locale index:

```js
// All 40 locales:
import { de, enGB } from 'date-fns/locale'

// 2 locales:
import { de } from 'date-fns/locale/de'
import { enGB } from 'date-fns/locale/en-GB'
```

### When a library imports the locales

The fix then names the library. Look for an option or an entry of it that has
fewer locales. When there is none, ask the library to add one.

Until then, Metro can leave the locales out. For example, each entry of zod 4
exports all of its locales. With this `metro.config.js`, zod has only English:

```js
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

config.resolver.resolveRequest = (context, name, platform) => {
  const fromZod = context.originModulePath.includes('/node_modules/zod/')
  if (fromZod && /\/locales\/index\.c?js$/.test(name)) {
    const english = name.replace('index', 'en')
    return context.resolveRequest(context, english, platform)
  }
  return context.resolveRequest(context, name, platform)
}

module.exports = config
```

The error messages of zod stay in English. Don't use this when your code
reads `z.locales`.

## How deadwood finds the locales in use

deadwood reads the source of your app code in the source maps. A locale
is in use when the code names it:

- in a string: `moment.locale('de')`, `'pt-BR'`,
- at the end of an import path: `import 'dayjs/locale/fr'`,
- in a named import from a locale folder: `import { enGB } from
  'date-fns/locale'`.

`en-GB`, `en_GB` and `enGB` are the same locale. When the app code names
no locale, deadwood keeps the largest one: the app needs at least one.

## How deadwood counts the saving

deadwood removes the locales that aren't in use from the module graph. The
saving is what goes away: their files, and the code that only they use.
The shared code of the locales stays.

## Limits

- deadwood reads only your app code. A locale that only a library names
  counts as not in use.
- An app can pick a locale at run time, such as from the settings of the
  phone. deadwood can't see those locales. Check the list before you
  remove one.
- deadwood doesn't check the translations of your app. They are usually
  there on purpose.
- A library that has all of its locales in one file, such as
  `moment-with-locales`, has no locale folder.

## JSON output

The finding has these fields in `data`:

| Field | What it is |
| --- | --- |
| `folder` | The path of the locale folder |
| `locales` | All the locales in the export, in order |
| `usedLocales` | The locales that the app code names |
| `keptLocales` | The locales that stay in the saving: `usedLocales`, or the largest one |
