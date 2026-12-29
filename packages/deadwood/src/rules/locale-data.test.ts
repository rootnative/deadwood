import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { type ModuleSpec, writeExport } from '../testing/write-export'
import { localeData } from './locale-data'
import { type Finding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-locale-data-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const CODES = [
  'af',
  'ar',
  'az',
  'be',
  'bg',
  'bn',
  'bs',
  'ca',
  'cs',
  'cy',
  'da',
  'de',
  'el',
  'en-AU',
  'en-CA',
  'en-GB',
  'en-US',
  'eo',
  'es',
  'et',
  'eu',
  'fa-IR',
  'fi',
  'fr',
  'fr-CA',
  'gl',
  'gu',
  'he',
  'hi',
  'hr',
  'hu',
  'hy',
  'id',
  'is',
  'it',
  'ja',
  'ka',
  'kk',
  'ko',
  'lt',
]
const FOLDER = '/node_modules/date-fns/locale'

interface AppOptions {
  /** The source of `app/_layout.tsx`. */
  layout: string
  codes?: string[]
  padding?: number
  /** The padding of one locale, to make it the largest. */
  large?: string
  /** `folder`: `locale/de/index.js` and `locale/de/_lib/localize.js`; `file`: `locale/de.js`. */
  form?: 'folder' | 'file'
  pkg?: string
  /** The locale folder in the package. The default is `locale`. */
  folder?: string
  more?: ModuleSpec[]
  /** What the layout imports. The default is the locale index and `more`. */
  imports?: number[]
}

/**
 * The layout imports a locale index of a date library, and the index
 * imports each locale. The locale folder also has the index and shared
 * code, which aren't locales.
 */
function readApp(options: AppOptions): ExportGraph {
  const codes = options.codes ?? CODES
  const pkg = options.pkg ?? 'date-fns'
  const folder = `/node_modules/${pkg}/${options.folder ?? 'locale'}`
  const padding = options.padding ?? 300
  const locales: ModuleSpec[] = []
  codes.forEach((code, i) => {
    const pad = code === options.large ? padding * 10 : padding
    if (options.form === 'file') {
      locales.push({
        id: 100 + i,
        path: `${folder}/${code}.js`,
        deps: [9],
        padding: pad,
      })
    } else {
      locales.push(
        {
          id: 100 + i,
          path: `${folder}/${code}/index.js`,
          deps: [200 + i, 9],
          padding: pad,
        },
        {
          id: 200 + i,
          path: `${folder}/${code}/_lib/localize.js`,
          padding: pad,
        },
      )
    }
  })
  const more = options.more ?? []
  writeExport(dist, {
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3] },
          {
            id: 3,
            path: '/app/_layout.tsx',
            deps: options.imports ?? [8, ...more.map((m) => m.id)],
            source: options.layout,
          },
          {
            id: 8,
            path: `${folder}/index.js`,
            deps: codes.map((_, i) => 100 + i),
          },
          { id: 9, path: `${folder}/_lib/buildLocalizeFn.js`, padding: 500 },
          ...locales,
          ...more,
        ],
        roots: [1],
      },
    ],
  })
  return readExport(dist)
}

const check = (graph: ExportGraph): Finding[] => runRules(graph, [localeData])

const EN_US = 100 + CODES.indexOf('en-US')

/** The ids of the modules of the locales other than `kept`. */
const cutOf = (kept: string[], codes = CODES) =>
  codes.flatMap((code, i) => (kept.includes(code) ? [] : [100 + i, 200 + i]))

describe('locale-data', () => {
  it('finds the locales that the app code doesn’t name', () => {
    const graph = readApp({
      layout: `import { de, enGB } from 'date-fns/locale'`,
    })
    const gone = removal(graph, cutOf(['de', 'en-GB']))
    const locales = [...graph.modules.values()].filter((m) =>
      /\/locale\/[a-z]{2}(?:-[A-Z]{2})?\//.test(m.path),
    )

    expect(check(graph)).toEqual([
      {
        rule: 'locale-data',
        subject: 'date-fns/locale',
        size: {
          bytes: locales.reduce((sum, m) => sum + m.bytes, 0),
          gzip: locales.reduce((sum, m) => sum + m.gzip, 0),
        },
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        message:
          'the export has 40 locales, and the app code names 2: de, en-GB',
        chain: ['app/_layout.tsx', 'date-fns'],
        fix: 'Import only the locales that the app uses: de, en-GB.',
        docs: 'https://rootnative.org/deadwood/rules/locale-data/',
        data: {
          folder: FOLDER,
          locales: [...CODES].sort(),
          usedLocales: ['de', 'en-GB'],
          keptLocales: ['de', 'en-GB'],
        },
      },
    ])
    // The shared code of the locales stays.
    expect(gone.modules.map((m) => m.path)).not.toContain(
      `${FOLDER}/_lib/buildLocalizeFn.js`,
    )
  })

  it('reads a locale in a string, in an import path, and a file of each locale', () => {
    const graph = readApp({
      layout: [`import 'dayjs/locale/fr'`, `dayjs.locale('pt_BR')`].join('\n'),
      codes: [...CODES, 'pt-BR'],
      form: 'file',
      padding: 800,
      pkg: 'dayjs',
    })

    expect(check(graph)[0]?.data.usedLocales).toEqual(['fr', 'pt-BR'])
  })

  it('keeps the largest locale when the app code names none', () => {
    const graph = readApp({
      layout: `import * as locales from 'date-fns/locale'`,
      large: 'ja',
    })
    const [found] = check(graph)

    expect(found?.message).toBe(
      'the export has 40 locales, and the app code names none',
    )
    expect(found?.fix).toBe('Import only the locales that the app uses.')
    expect(found?.data).toMatchObject({ usedLocales: [], keptLocales: ['ja'] })
    expect(found?.saving.gzip).toBe(removal(graph, cutOf(['ja'])).gzip)
  })

  /** The app imports `/index.js` of a package, which reaches the locale index (8). */
  const readLibrary = (path: string, more: ModuleSpec[]) =>
    readApp({
      layout: `import { z } from 'schema'`,
      pkg: 'schema',
      imports: [30],
      more: [{ id: 30, path, deps: [31] }, ...more],
    })

  it('names the library when it imports all its locales itself', () => {
    const graph = readLibrary('/node_modules/schema/index.js', [
      { id: 31, path: '/node_modules/schema/external.js', deps: [8] },
    ])

    expect(check(graph)[0]).toMatchObject({
      subject: 'schema/locale',
      fix: 'Look for an entry of schema without its locales, or ask schema to add one: schema imports all of them itself.',
    })
  })

  it('names another library that imports all the locales', () => {
    const graph = readLibrary('/node_modules/date-picker/index.js', [
      { id: 31, path: '/node_modules/schema/locale.js', deps: [8] },
    ])

    expect(check(graph)[0]?.fix).toBe(
      'Look for an option of date-picker that takes the locales from you, or ask date-picker to add one: it imports all the locales of schema.',
    )
  })

  it('gives the fix for the app when the app and a library import them', () => {
    const graph = readApp({
      layout: `import { de } from 'date-fns/locale'`,
      more: [{ id: 30, path: '/node_modules/date-picker/index.js', deps: [8] }],
    })

    expect(check(graph)[0]?.fix).toBe(
      'Import only the locales that the app uses: de.',
    )
  })

  it('knows a locale entry next to the folder, and one locale as the default', () => {
    const graph = readApp({
      layout: `import { format } from 'date-fns'\nimport { de } from 'date-fns/locale'`,
      imports: [30, 31],
      more: [
        { id: 30, path: '/node_modules/date-fns/locale.js', deps: [8] },
        { id: 31, path: '/node_modules/date-fns/index.js', deps: [EN_US] },
      ],
    })

    expect(check(graph)[0]?.fix).toBe(
      'Import only the locales that the app uses: de.',
    )
  })

  it('counts the locales that an entry imports, not their files', () => {
    const files = [40, 41, 42, 43, 44]
    const graph = readApp({
      layout: `import { format } from 'date-fns'`,
      imports: [30, 31],
      // The rule keeps the largest locale, so that must not be `en-US`.
      large: 'ja',
      more: [
        { id: 30, path: '/node_modules/date-picker/index.js', deps: [8] },
        { id: 31, path: '/node_modules/date-fns/index.js', deps: files },
        ...files.map((id) => ({
          id,
          path: `${FOLDER}/en-US/_lib/part-${id}.js`,
        })),
      ],
    })

    expect(check(graph)[0]?.fix).toContain('an option of date-picker')
  })

  it('reads the locales one folder down', () => {
    const graph = readApp({
      layout: `import 'intl/locale-data/jsonp/de'`,
      form: 'file',
      padding: 800,
      pkg: 'intl',
      folder: 'locale-data/jsonp',
    })

    expect(check(graph)[0]?.data.usedLocales).toEqual(['de'])
  })

  it('counts a locale that another package names as unused', () => {
    const graph = readApp({
      layout: `import { de } from 'date-fns/locale'`,
      more: [
        {
          id: 20,
          path: '/node_modules/date-picker/index.js',
          source: `const fallback = 'fr'`,
        },
      ],
    })

    expect(check(graph)[0]?.data.usedLocales).toEqual(['de'])
  })

  it('finds nothing for fewer than 5 locales', () => {
    const graph = readApp({
      layout: `import { de } from 'date-fns/locale'`,
      codes: ['de', 'en-US', 'es', 'fr'],
      padding: 3000,
    })

    expect(check(graph)).toEqual([])
  })

  it('finds nothing when the saving is under 10 KB', () => {
    const graph = readApp({
      layout: `import { de } from 'date-fns/locale'`,
      padding: 20,
    })

    expect(check(graph)).toEqual([])
  })

  it('finds nothing for files named by country code outside a locale folder', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/_layout.tsx',
              deps: CODES.map((_, i) => 100 + i),
            },
            ...CODES.map((code, i) => ({
              id: 100 + i,
              path: `/node_modules/flags/icons/${code}.js`,
              padding: 600,
            })),
          ],
          roots: [1],
        },
      ],
    })

    expect(check(readExport(dist))).toEqual([])
  })

  it('finds nothing for the translations of the app', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/_layout.tsx',
              deps: CODES.map((_, i) => 100 + i),
            },
            ...CODES.map((code, i) => ({
              id: 100 + i,
              path: `/app/locales/${code}.json`,
              padding: 600,
            })),
          ],
          roots: [1],
        },
      ],
    })

    expect(check(readExport(dist))).toEqual([])
  })
})
