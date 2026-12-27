import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import {
  type ModuleSpec,
  noise,
  type WrittenExport,
  writeExport,
} from '../testing/write-export'
import { largeJson } from './large-json'
import { type Finding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-large-json-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const COUNTRIES = '/app/data/countries.json'
const CITIES = '/app/data/cities.json'

/** A JSON module of `entries` keys with text values. 800 entries gzip to about 30 KB. */
function json(id: number, path: string, entries = 800): ModuleSpec {
  const text = JSON.stringify(
    Object.fromEntries(
      Array.from({ length: entries }, (_, i) => [
        `k${i}`,
        noise(40, id * 10_000 + i),
      ]),
    ),
  )
  return { id, path, body: `m.exports=${text}`, source: text }
}

interface AppOptions {
  pages?: Record<string, string[]>
  countries?: ModuleSpec
  /** The body of the layout. */
  layout?: string
}

/**
 * The layout imports the countries in the entry bundle. The settings route
 * imports the cities in its own bundle, as an async import.
 */
function writeApp(options: AppOptions = {}): {
  graph: ExportGraph
  written: WrittenExport
} {
  const written = writeExport(dist, {
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3], asyncDeps: { 4: 'route' } },
          { id: 3, path: '/app/_layout.tsx', deps: [5], body: options.layout },
          options.countries ?? json(5, COUNTRIES),
        ],
        roots: [1],
      },
      {
        name: 'route',
        modules: [
          { id: 4, path: '/app/settings.tsx', deps: [6] },
          json(6, CITIES),
        ],
      },
    ],
    pages: options.pages ?? { 'index.html': ['entry'] },
  })
  return { graph: readExport(dist), written }
}

const check = (graph: ExportGraph): Finding[] => runRules(graph, [largeJson])

describe('large-json', () => {
  it('finds a large JSON module in a bundle that a page loads', () => {
    const { graph, written } = writeApp()
    const { bytes, gzip } = removal(graph, [5])

    expect(gzip).toBeGreaterThan(20 * 1024)
    expect(check(graph)).toEqual([
      {
        rule: 'large-json',
        subject: COUNTRIES,
        size: { bytes, gzip },
        saving: { bytes, gzip },
        message: 'a JSON module that the app loads at start',
        chain: ['app/_layout.tsx', 'app/data/countries.json'],
        fix: 'Load it when the app needs it, with import() or fetch().',
        docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/large-json.md',
        data: { bundle: written.files.entry, pages: ['index.html'] },
      },
    ])
  })

  it('finds a JSON module of a route bundle that a page loads with a script tag', () => {
    const { graph } = writeApp({
      pages: { 'index.html': ['entry'], 'settings.html': ['entry', 'route'] },
    })
    const pages = Object.fromEntries(
      check(graph).map((f) => [f.subject, f.data.pages]),
    )

    expect(pages).toEqual({
      [COUNTRIES]: ['index.html', 'settings.html'],
      [CITIES]: ['settings.html'],
    })
  })

  it('finds each large JSON module of an export with no page', () => {
    const { graph } = writeApp({ pages: {} })

    expect(
      check(graph)
        .map((f) => f.subject)
        .sort(),
    ).toEqual([CITIES, COUNTRIES])
  })

  it('measures the module, not its share of the bundle by raw size', () => {
    // The layout is large, and gzip makes it very small.
    const { graph } = writeApp({
      layout: `m.exports="${'a'.repeat(100_000)}"`,
    })

    expect(graph.modules.get(5)?.gzip).toBeLessThan(20 * 1024)
    expect(check(graph).map((f) => f.subject)).toEqual([COUNTRIES])
  })

  it('finds nothing for a JSON module up to 20 KB', () => {
    const { graph } = writeApp({ countries: json(5, COUNTRIES, 500) })
    const { bytes, gzip } = removal(graph, [5])

    expect(bytes).toBeGreaterThan(20 * 1024)
    expect(gzip).toBeGreaterThan(10 * 1024)
    expect(gzip).toBeLessThanOrEqual(20 * 1024)
    expect(check(graph)).toEqual([])
  })

  it.each([
    ['a glyph map', 0xf0001, []],
    ['other numbers', 1000, [COUNTRIES]],
  ])('looks at the code points: %s', (_, first, subjects) => {
    const text = JSON.stringify(
      Object.fromEntries(
        Array.from({ length: 1500 }, (_, i) => [noise(16, i), first + i]),
      ),
    )
    const { graph } = writeApp({
      countries: {
        id: 5,
        path: COUNTRIES,
        body: `m.exports=${text}`,
        source: text,
      },
    })

    expect(removal(graph, [5]).gzip).toBeGreaterThan(20 * 1024)
    expect(check(graph).map((f) => f.subject)).toEqual(subjects)
  })

  it('finds nothing for a large module that is not JSON', () => {
    const { graph } = writeApp({
      countries: { ...json(5, COUNTRIES), path: '/app/data/countries.js' },
    })

    expect(check(graph)).toEqual([])
  })

  it.each(['ios', 'android'])(
    'gives no import() as the fix on %s, where it stays in the one bundle',
    (platform) => {
      writeExport(dist, {
        platform,
        bundles: [
          {
            name: 'index',
            modules: [
              { id: 1, path: '/app/index.tsx', deps: [2] },
              { id: 2, path: '/data/table.json', padding: 40_000 },
            ],
            roots: [1],
          },
        ],
      })
      const [found] = check(readExport(dist, platform))

      expect(found?.subject).toBe('/data/table.json')
      expect(found?.fix).toBe('Load it when the app needs it, with fetch().')
    },
  )
})
