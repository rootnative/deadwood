import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DeadwoodError } from '../errors'
import { type ExportSpec, writeExport } from '../testing/write-export'
import { readExport } from './read'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-read-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const FONT = '/assets/node_modules/@scope/icons/fonts/Icons.6e43.ttf'
const IMAGE = '/assets/node_modules/expo-router/assets/error.d1ea.png'

/** A small app: the runtime, an entry bundle with a route list, and one route chunk. */
const APP: ExportSpec = {
  bundles: [
    {
      name: '__expo-metro-runtime',
      scripts: [
        {
          path: '__prelude__',
          code: 'var __BUNDLE_START_TIME__=0,__DEV__=false',
        },
        {
          path: '/node_modules/@expo/cli/build/metro-require/require.js',
          code: 'var __d=1',
        },
      ],
    },
    {
      name: 'entry',
      modules: [
        {
          id: 1,
          path: '/app/_layout.tsx',
          deps: [2, 3],
          source: 'import Icons from "@scope/icons"',
        },
        { id: 2, path: '/node_modules/react/index.js', padding: 4000 },
        { id: 3, path: '/node_modules/@scope/icons/index.js', deps: [4] },
        {
          id: 4,
          path: '/node_modules/@scope/icons/fonts/Icons.ttf',
          asset: { path: FONT, bytes: 2000 },
        },
        { id: 5, path: '/app?ctx=1', deps: [6], asyncDeps: { 7: 'index' } },
        {
          id: 6,
          path: '/node_modules/expo-router/build/import-mode.js',
          source: null,
        },
      ],
      roots: [5, 1],
    },
    {
      name: 'index',
      modules: [
        { id: 7, path: '/app/index.tsx', deps: [2, 8] },
        {
          id: 8,
          path: '/node_modules/expo-router/assets/error.png',
          asset: { path: IMAGE, bytes: 300, form: 'uri' },
        },
      ],
    },
  ],
}

describe('readExport', () => {
  it('reads each module with its file, package, bundle and dependencies', () => {
    const { files } = writeExport(dist, APP)
    const graph = readExport(dist)

    expect([...graph.modules.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(graph.modules.get(1)).toMatchObject({
      path: '/app/_layout.tsx',
      package: null,
      bundle: files.entry,
      deps: [2, 3],
      asyncDeps: [],
    })
    expect(graph.modules.get(3)).toMatchObject({
      package: '@scope/icons',
      deps: [4],
    })
    expect(graph.modules.get(7)).toMatchObject({
      bundle: files.index,
      deps: [2, 8],
    })
    expect(graph.problems).toEqual([])
  })

  it('counts every byte of a bundle: its modules plus the overhead', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)

    for (const bundle of graph.bundles) {
      const inModules = bundle.modules.reduce(
        (s, id) => s + (graph.modules.get(id)?.bytes ?? 0),
        0,
      )
      expect(inModules + bundle.overhead).toBe(bundle.bytes)
    }
    const runtime = graph.bundles.find((b) =>
      b.file.includes('__expo-metro-runtime'),
    )
    expect(runtime?.modules).toEqual([])
    expect(runtime?.overhead).toBe(runtime?.bytes)
  })

  it('gives each module a share of the gzip size of its bundle', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)
    const entry = graph.bundles.find((b) => b.file.includes('/entry-'))
    if (!entry) throw new Error('no entry bundle')

    const shares = entry.modules.map((id) => graph.modules.get(id)?.gzip ?? 0)
    expect(shares.reduce((s, n) => s + n, 0)).toBeLessThanOrEqual(
      entry.gzip + entry.modules.length,
    )
    // The module with 4,000 characters that gzip can't shrink has most of it.
    expect(graph.modules.get(2)?.gzip).toBeGreaterThan(entry.gzip * 0.7)
  })

  it('reads the require.context form: the async dependencies and their bundle', () => {
    const { files } = writeExport(dist, APP)
    const graph = readExport(dist)

    expect(graph.modules.get(5)).toMatchObject({ deps: [6, 7], asyncDeps: [7] })
    expect(graph.chunks.get(7)).toBe(files.index)
  })

  it('finds the modules that the entry bundle runs', () => {
    writeExport(dist, APP)
    expect(readExport(dist).roots).toEqual([5, 1])
  })

  it('links each asset file to the module that exports it, in both forms', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)

    expect(graph.modules.get(4)?.assets).toEqual([FONT])
    expect(graph.modules.get(8)?.assets).toEqual([IMAGE])
    expect(graph.assets.get(FONT)).toMatchObject({ bytes: 2000, modules: [4] })
    expect(graph.assets.get(FONT)?.gzip).toBeGreaterThan(1900)
    expect(graph.assets.get(IMAGE)).toMatchObject({ bytes: 300, modules: [8] })
    expect(graph.assets.get(FONT)?.hash).toBe(
      createHash('sha256')
        .update(readFileSync(join(dist, FONT)))
        .digest('hex'),
    )
  })

  it('keeps the original source of a module when the source map has it', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)

    expect(graph.modules.get(1)?.source).toBe(
      'import Icons from "@scope/icons"',
    )
    expect(graph.modules.get(6)?.source).toBeNull()
  })

  it('counts bytes in UTF-8, and finds the next module after non-ASCII code', () => {
    const body = 'm.exports="é 🌲"'
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/app/a.ts', body, deps: [2] },
            { id: 2, path: '/app/b.ts' },
          ],
        },
      ],
    })
    const graph = readExport(dist)

    const text = `__d(function(g,r,i,a,m,e,d){${body}},1,[2]);`
    expect(graph.modules.get(1)?.bytes).toBe(Buffer.byteLength(text))
    expect(graph.modules.get(2)?.path).toBe('/app/b.ts')
    expect(graph.problems).toEqual([])
  })

  it('reports a dependency that no bundle has', () => {
    writeExport(dist, {
      bundles: [
        { name: 'entry', modules: [{ id: 1, path: '/app/a.ts', deps: [99] }] },
      ],
    })
    expect(readExport(dist).problems).toEqual([
      'Module 1 (/app/a.ts) needs module 99, which no bundle has.',
    ])
  })

  it('reports an asset that the export has no file for', () => {
    writeExport(dist, APP)
    unlinkSync(join(dist, FONT))
    const graph = readExport(dist)

    expect(graph.problems).toEqual([
      `The export has no file for the asset ${FONT}.`,
    ])
    expect(graph.assets.get(FONT)).toMatchObject({
      bytes: 0,
      hash: null,
      modules: [4],
    })
  })

  it('skips a string that names a folder of the export', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/a.ts',
              body: 'm.exports=["/assets/images","/assets/images/"]',
            },
            {
              id: 2,
              path: '/assets/images/logo.png',
              asset: { path: '/assets/images/logo.d1ea.png', bytes: 300 },
            },
          ],
        },
      ],
    })
    const graph = readExport(dist)

    expect(graph.modules.get(1)?.assets).toEqual([])
    expect([...graph.assets.keys()]).toEqual(['/assets/images/logo.d1ea.png'])
    expect(graph.problems).toEqual([])
  })

  it('reports a module id that two bundles have', () => {
    writeExport(dist, {
      bundles: [
        { name: 'a', modules: [{ id: 1, path: '/app/a.ts' }] },
        { name: 'b', modules: [{ id: 1, path: '/app/b.ts' }] },
      ],
    })
    expect(readExport(dist).problems).toEqual([
      expect.stringMatching(
        /^Module 1 is in two bundles: .*\/a-.*\.js and .*\/b-.*\.js\.$/,
      ),
    ])
  })

  it('counts a bundle with a source map that has no sections as overhead', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [{ id: 1, path: '/app/a.ts' }],
          map: 'plain',
        },
      ],
    })
    const graph = readExport(dist)

    expect(graph.modules.size).toBe(0)
    expect(graph.bundles[0]?.overhead).toBe(graph.bundles[0]?.bytes)
    expect(graph.problems).toEqual([
      expect.stringContaining('the source map has no sections'),
    ])
  })

  it('asks for --source-maps when a bundle has no source map', () => {
    writeExport(dist, {
      bundles: [
        { name: 'entry', modules: [{ id: 1, path: '/app/a.ts' }], map: 'none' },
      ],
    })
    expect(() => readExport(dist)).toThrow(DeadwoodError)
    expect(() => readExport(dist)).toThrow(/--source-maps/)
  })

  it('asks for an export when the folder has no bundles', () => {
    expect(() => readExport(dist)).toThrow(DeadwoodError)
    expect(() => readExport(dist)).toThrow(
      /expo export --platform web --source-maps/,
    )
    expect(() => readExport(dist, 'ios')).toThrow(/no ios bundles/)
  })
})
