import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { type ExportSpec, writeExport } from '../testing/write-export'
import { chainTo, chainToAny, describeChain, reachable, removal } from './graph'
import { readExport } from './read'
import type { ExportGraph } from './types'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-graph-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const FONT = '/assets/node_modules/@scope/icons/fonts/Icons.6e43.ttf'
const LOGO = '/assets/assets/logo.aa11.png'

/**
 * A router entry with a list of two routes. A button of the app draws an
 * icon through a UI library. The icon package (8 to 10) has an import
 * cycle, and a font loader (11, 12) that only it uses.
 */
const APP: ExportSpec = {
  bundles: [
    {
      name: 'entry',
      modules: [
        { id: 16, path: '/node_modules/expo/build/winter/index.js' },
        { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2, 3] },
        { id: 2, path: '/node_modules/react/index.js' },
        { id: 3, path: '/app?ctx=1', asyncDeps: { 4: 'layout', 5: 'index' } },
        { id: 20, path: '/node_modules/orphan/index.js', deps: [2, 21] },
        { id: 21, path: '/node_modules/orphan/lib.js' },
      ],
      roots: [16, 1],
    },
    {
      name: 'layout',
      modules: [
        { id: 4, path: '/app/_layout.tsx', deps: [2, 6] },
        { id: 6, path: '/components/button.tsx', deps: [2, 7, 13] },
        { id: 7, path: '/node_modules/ui-kit/icon.js', deps: [8] },
        {
          id: 8,
          path: '/node_modules/@scope/icons/index.js',
          deps: [9, 10, 11],
        },
        { id: 9, path: '/node_modules/@scope/icons/glyphs.js', deps: [8] },
        {
          id: 10,
          path: '/node_modules/@scope/icons/fonts/Icons.ttf',
          asset: { path: FONT, bytes: 2000 },
        },
        {
          id: 11,
          path: '/node_modules/font-loader/index.js',
          deps: [12, 13],
          padding: 500,
        },
        { id: 12, path: '/node_modules/font-loader/platform.js' },
        { id: 13, path: '/node_modules/shared/index.js' },
      ],
    },
    {
      name: 'index',
      modules: [
        { id: 5, path: '/app/index.tsx', deps: [2, 6, 14, 15] },
        {
          id: 14,
          path: '/assets/logo.png',
          asset: { path: LOGO, bytes: 300, form: 'uri' },
        },
        {
          id: 15,
          path: '/components/logo.png',
          asset: { path: LOGO, bytes: 300, form: 'uri' },
        },
      ],
    },
  ],
}

function readApp(): ExportGraph {
  writeExport(dist, APP)
  return readExport(dist)
}

const ids = (modules: { id: number }[]) => modules.map((m) => m.id).sort(byId)
const byId = (a: number, b: number) => a - b
const idsOfPackage = (graph: ExportGraph, name: string) =>
  [...graph.modules.values()].filter((m) => m.package === name).map((m) => m.id)

describe('reachable', () => {
  it('walks the imports from the entry roots, async imports too', () => {
    const reached = reachable(readApp())

    expect([...reached].sort(byId)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ])
  })

  it("doesn't go into a cut module", () => {
    const reached = reachable(readApp(), new Set([6]))

    expect([...reached].sort(byId)).toEqual([1, 2, 3, 4, 5, 14, 15, 16])
  })

  it('reaches nothing when the export has no entry root', () => {
    writeExport(dist, {
      bundles: [{ name: 'entry', modules: [{ id: 1, path: '/app/a.ts' }] }],
    })
    expect(reachable(readExport(dist)).size).toBe(0)
  })
})

describe('removal', () => {
  it('gives the cut modules and the modules that only they keep', () => {
    const graph = readApp()
    const gone = removal(graph, idsOfPackage(graph, '@scope/icons'))

    // 13 stays: the button imports it too. 2 stays: the entry imports it.
    expect(ids(gone.modules)).toEqual([8, 9, 10, 11, 12])
    expect(gone.assets.map((a) => a.path)).toEqual([FONT])
  })

  it('gives the same result from the one module that the app imports', () => {
    const graph = readApp()

    // 9 imports 8 back. The cycle doesn't keep the two in the export.
    expect(ids(removal(graph, [8]).modules)).toEqual([8, 9, 10, 11, 12])
  })

  it('adds up the bytes of the modules and the assets', () => {
    const graph = readApp()
    const gone = removal(graph, [8])
    const font = graph.assets.get(FONT)
    if (!font) throw new Error('no font')

    const modules = gone.modules.reduce((s, m) => s + m.bytes, 0)
    expect(gone.bytes).toBe(modules + font.bytes)
    expect(gone.gzip).toBeGreaterThan(font.gzip)
    expect(gone.bytes).toBeGreaterThan(2500)
  })

  it('measures the gzip size that each bundle loses', () => {
    // Two modules of the same size: gzip can make only the second one smaller.
    const hard = { path: '/hard.js', padding: 20_000 }
    const easy = { path: '/easy.js', body: `m.exports="${'a'.repeat(20_000)}"` }
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/index.tsx',
              deps: [2, 3],
              asyncDeps: { 4: 'lazy' },
            },
            { id: 2, ...hard },
            { id: 3, ...easy },
          ],
          roots: [1],
        },
        { name: 'lazy', modules: [{ id: 4, path: '/lazy.js', padding: 5000 }] },
      ],
    })
    const graph = readExport(dist)
    const gzip = (...cut: number[]) => removal(graph, cut).gzip

    // 64 letters hold 6 of the 8 bits of a byte.
    expect(gzip(2)).toBeGreaterThan(20_000 * 0.74)
    expect(gzip(2)).toBeLessThan(20_000 * 0.8)
    expect(gzip(3)).toBeGreaterThan(0)
    expect(gzip(3)).toBeLessThan(200)
    expect(gzip(2, 4)).toBe(gzip(2) + gzip(4))
    expect(gzip(4)).toBeGreaterThan(5000 * 0.74)
    expect(gzip(4)).toBeLessThan(5000 * 0.85)
  })

  it('keeps an asset that a module outside the removal exports too', () => {
    const graph = readApp()

    const one = removal(graph, [14])
    expect(ids(one.modules)).toEqual([14])
    expect(one.assets).toEqual([])

    const both = removal(graph, [14, 15])
    expect(both.assets.map((a) => a.path)).toEqual([LOGO])
  })

  it('keeps the modules that the fix imports directly, and what they import', () => {
    const graph = readApp()
    const gone = removal(graph, [8], [11])

    // The app drops the icons, and imports the font loader (11) itself.
    expect(ids(gone.modules)).toEqual([8, 9, 10])
    expect(gone.assets.map((a) => a.path)).toEqual([FONT])
  })

  it('gives nothing for a module that no root reaches', () => {
    const gone = removal(readApp(), [20])

    expect(gone).toEqual({ modules: [], assets: [], bytes: 0, gzip: 0 })
  })
})

describe('chainTo', () => {
  it('gives the shortest chain from an entry root', () => {
    const graph = readApp()

    expect(chainTo(graph, 10)).toEqual([1, 3, 4, 6, 7, 8, 10])
    expect(chainTo(graph, 2)).toEqual([1, 2])
    expect(chainTo(graph, 16)).toEqual([16])
  })

  it('gives null for a module that no root reaches', () => {
    const graph = readApp()

    expect(chainTo(graph, 21)).toBeNull()
    expect(chainTo(graph, 999)).toBeNull()
  })
})

describe('chainToAny', () => {
  it('gives the chain to the nearest module of a package', () => {
    const graph = readApp()

    // 8 is the module that the UI library imports. 10 is one step more.
    expect(chainToAny(graph, [10, 9, 8])).toEqual([1, 3, 4, 6, 7, 8])
    expect(chainToAny(graph, idsOfPackage(graph, 'shared'))).toEqual([
      1, 3, 4, 6, 13,
    ])
    expect(chainToAny(graph, [16, 10])).toEqual([16])
  })

  it('gives null when no root reaches one of the modules', () => {
    const graph = readApp()

    expect(chainToAny(graph, [20, 21])).toBeNull()
    expect(chainToAny(graph, [])).toBeNull()
  })

  it('goes through the layout, then through the route nearest to the root', () => {
    // The order of the routes is the order of Metro: by name.
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
            {
              id: 2,
              path: '/app?ctx=1',
              asyncDeps: { 3: 'routes', 4: 'routes', 5: 'routes', 6: 'routes' },
            },
          ],
          roots: [1],
        },
        {
          name: 'routes',
          modules: [
            { id: 3, path: '/app/(tabs)/_layout.tsx', deps: [7, 8] },
            { id: 4, path: '/app/+not-found.tsx', deps: [7, 8, 9, 10] },
            { id: 5, path: '/app/_layout.tsx', deps: [7] },
            { id: 6, path: '/app/index.tsx', deps: [7, 8, 9] },
            { id: 7, path: '/node_modules/in-all/index.js' },
            { id: 8, path: '/node_modules/not-in-root-layout/index.js' },
            { id: 9, path: '/node_modules/in-two-routes/index.js' },
            { id: 10, path: '/node_modules/in-not-found/index.js' },
          ],
        },
      ],
    })
    const graph = readExport(dist)

    expect(chainTo(graph, 7)).toEqual([1, 2, 5, 7])
    expect(chainTo(graph, 8)).toEqual([1, 2, 3, 8])
    expect(chainTo(graph, 9)).toEqual([1, 2, 6, 9])
    expect(chainTo(graph, 10)).toEqual([1, 2, 4, 10])
  })
})

describe('describeChain', () => {
  it('starts at the first file of the app, and gives each package one time', () => {
    const graph = readApp()

    expect(describeChain(graph, [1, 3, 4, 6, 7, 8, 10])).toEqual([
      'app/_layout.tsx',
      'components/button.tsx',
      'ui-kit',
      '@scope/icons',
    ])
  })

  it('gives all the chain when no file of the app is in it', () => {
    const graph = readApp()

    expect(describeChain(graph, [1, 2])).toEqual(['expo-router', 'react'])
  })
})
