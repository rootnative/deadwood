import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { type ModuleSpec, writeExport } from '../testing/write-export'
import { POLYFILLS, polyfill } from './polyfill'
import { type Finding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-polyfill-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

interface AppOptions {
  pkg: string
  platform?: string
  /** The packages that import the polyfill. `app` is the layout. */
  importers?: string[]
  padding?: number
}

/** The polyfill has two modules (10, 11). Each importer imports module 10. */
function readApp(options: AppOptions): ExportGraph {
  const platform = options.platform ?? 'web'
  const importers = options.importers ?? ['app']
  const libraries: ModuleSpec[] = importers
    .filter((name) => name !== 'app')
    .map((name, i) => ({
      id: 20 + i,
      path: `/node_modules/${name}/index.js`,
      deps: [10],
    }))
  writeExport(dist, {
    platform,
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3] },
          {
            id: 3,
            path: '/app/_layout.tsx',
            deps: [
              ...(importers.includes('app') ? [10] : []),
              ...libraries.map((m) => m.id),
            ],
          },
          {
            id: 10,
            path: `/node_modules/${options.pkg}/dist/index.js`,
            deps: [11],
            padding: options.padding ?? 1500,
          },
          {
            id: 11,
            path: `/node_modules/${options.pkg}/dist/lib.js`,
            padding: options.padding ?? 1500,
          },
          ...libraries,
        ],
        roots: [1],
      },
    ],
    pages: platform === 'web' ? undefined : {},
  })
  return readExport(dist, platform)
}

const check = (graph: ExportGraph): Finding[] => runRules(graph, [polyfill])

describe('polyfill', () => {
  it('finds a polyfill of a feature that all current browsers have', () => {
    const graph = readApp({ pkg: 'whatwg-fetch' })
    const gone = removal(graph, [10, 11])
    const modules = [10, 11].map((id) => graph.modules.get(id))

    expect(check(graph)).toEqual([
      {
        rule: 'polyfill',
        subject: 'whatwg-fetch',
        size: {
          bytes: modules.reduce((sum, m) => sum + (m?.bytes ?? 0), 0),
          gzip: modules.reduce((sum, m) => sum + (m?.gzip ?? 0), 0),
        },
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        message: 'a polyfill of fetch',
        chain: ['app/_layout.tsx', 'whatwg-fetch'],
        fix: 'Remove the import of whatwg-fetch from the web build: all current browsers have fetch. If iOS or Android need it, import it in a .native.js file.',
        docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/polyfill.md',
        data: {
          feature: 'fetch',
          source:
            'https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch',
          importers: ['app'],
        },
      },
    ])
  })

  it('finds a polyfill that only the web has no need for, on the web only', () => {
    const pkg = 'react-native-url-polyfill'

    expect(check(readApp({ pkg }))).toHaveLength(1)
    expect(check(readApp({ pkg, platform: 'ios' }))).toEqual([])
  })

  it('finds a polyfill of a feature that Hermes has, on iOS and Android', () => {
    const [found] = check(readApp({ pkg: 'es6-promise', platform: 'android' }))

    expect(found?.fix).toBe(
      'Remove the import of es6-promise: Hermes has Promise.',
    )
  })

  it('finds nothing on iOS for a feature that the list of Hermes doesn’t name', () => {
    expect(check(readApp({ pkg: 'array-includes', platform: 'ios' }))).toEqual(
      [],
    )
  })

  it('finds nothing when React Native or Expo imports the polyfill too', () => {
    const graph = readApp({
      pkg: 'abort-controller',
      importers: ['app', 'react-native-web'],
    })

    expect(check(graph)).toEqual([])
  })

  it('tells the app to update a package that imports the polyfill', () => {
    const [found] = check(
      readApp({ pkg: 'object-assign', importers: ['old-lib'] }),
    )

    expect(found?.fix).toBe(
      'Update the package that imports object-assign, or ask it to drop object-assign: all current browsers have Object.assign.',
    )
    expect(found?.data.importers).toEqual(['old-lib'])
  })

  it('finds nothing when the saving is under 1 KB', () => {
    expect(check(readApp({ pkg: 'whatwg-fetch', padding: 200 }))).toEqual([])
  })
})

describe('POLYFILLS', () => {
  it.each(POLYFILLS.map((row) => [row.feature, row]))(
    'gives %s its packages, a source and a platform',
    (_, row) => {
      expect(row.packages.length).toBeGreaterThan(0)
      expect(row.feature).not.toBe('')
      expect(row.source).toMatch(/^https:\/\/\S+$/)
      expect(row.web || row.native).toBe(true)
    },
  )

  it('gives each row on the page of the rule, with its platforms', () => {
    const page = readFileSync(
      fileURLToPath(
        new URL('../../../../docs/rules/polyfill.md', import.meta.url),
      ),
      'utf8',
    )
    const lines = page.split(/\r?\n/)
    const cell = (yes: boolean) => (yes ? 'Yes' : 'No')

    for (const row of POLYFILLS) {
      const line = lines.find(
        (l) => l.startsWith('| ') && l.includes(`\`${row.packages[0]}\``),
      )
      expect(line, row.feature).toBeDefined()
      for (const pkg of row.packages) expect(line).toContain(`\`${pkg}\``)
      expect(line).toMatch(
        new RegExp(`\\| ${cell(row.web)} \\| ${cell(row.native)} \\|$`),
      )
    }
  })

  it('has each package in one row', () => {
    const packages = POLYFILLS.flatMap((row) => row.packages)

    expect(new Set(packages).size).toBe(packages.length)
  })
})
