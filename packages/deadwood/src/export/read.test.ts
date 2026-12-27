import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DeadwoodError } from '../errors'
import {
  type ExportSpec,
  type ModuleSpec,
  writeExport,
} from '../testing/write-export'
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

  it('reads module functions in parentheses', () => {
    const read = (folder: string, parentheses: boolean) => {
      const target = join(dist, folder)
      writeExport(target, { ...APP, parentheses })
      return readExport(target)
    }
    const plain = read('plain', false)
    const wrapped = read('wrapped', true)
    const links = (graph: typeof plain) =>
      [...graph.modules.values()].map((m) => [
        m.id,
        m.path,
        m.deps,
        m.asyncDeps,
        m.assets,
      ])

    expect(
      readFileSync(
        join(dist, 'wrapped', wrapped.bundles[1]?.file ?? ''),
        'utf8',
      ),
    ).toContain('__d((function(')
    expect(links(wrapped)).toEqual(links(plain))
    expect(wrapped.modules.size).toBe(8)
    expect(wrapped.roots).toEqual(plain.roots)
    expect(wrapped.problems).toEqual([])
  })

  it('reports the modules that it cannot read, with one line for each bundle', () => {
    const { files } = writeExport(dist, APP)
    const file = join(dist, files.index ?? '')
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(/\},(\d+),/g, '}/**/,$1,'),
    )

    const { problems } = readExport(dist)
    expect(problems.filter((p) => p.includes("can't read"))).toEqual([
      `${files.index?.split('/').pop()}: can't read 2 of its 2 modules.`,
    ])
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

  it.each(['web', 'ios', 'android'])(
    'gives the same assets and chunks with a baseUrl on %s',
    (platform) => {
      const read = (folder: string, baseUrl?: string) => {
        const target = join(dist, folder)
        writeExport(target, { ...APP, platform, baseUrl })
        return readExport(target, platform)
      }
      const plain = read('plain')
      const based = read('based', '/docs/v1+2')

      expect(plain.assets.size).toBe(2)
      expect(based.assets).toEqual(plain.assets)
      expect(based.chunks).toEqual(plain.chunks)
      expect(based.problems).toEqual([])
    },
  )

  it('skips an asset path with no baseUrl when the app has one', () => {
    writeExport(dist, {
      baseUrl: '/docs',
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/app/a.ts', body: 'm.exports="/assets/a.png"' },
          ],
        },
      ],
    })
    const graph = readExport(dist)

    expect(graph.assets.size).toBe(0)
    expect(graph.problems).toEqual([])
  })

  describe.each(['ios', 'android'])('assets on %s', (platform) => {
    const LOGO = '/assets/assets/a/logo.png'
    const COPY = '/assets/assets/b/logo.png'
    const logo = (path: string) => ({
      path,
      bytes: 100,
      seed: 1,
      scales: [{ bytes: 200 }, { bytes: 300 }],
    })
    const write = (modules: ModuleSpec[]) =>
      writeExport(dist, { platform, bundles: [{ name: 'index', modules }] })

    it('gives an asset the path of its source and the bytes of all its scales', () => {
      write([{ id: 1, path: '/assets/a/logo.png', asset: logo(LOGO) }])
      const graph = readExport(dist, platform)
      const asset = graph.assets.get(LOGO)

      expect(graph.problems).toEqual([])
      expect([...graph.assets.keys()]).toEqual([LOGO])
      expect(graph.modules.get(1)?.assets).toEqual([LOGO])
      expect(asset).toMatchObject({ bytes: 600, modules: [1] })
      expect(asset?.files).toHaveLength(3)
      for (const file of asset?.files ?? []) {
        expect(file).toMatch(/^\/assets\/[0-9a-f]{32}$/)
      }
    })

    it('gives two assets with one hash for two copies that share their files', () => {
      write([
        { id: 1, path: '/assets/a/logo.png', asset: logo(LOGO) },
        { id: 2, path: '/assets/b/logo.png', asset: logo(COPY) },
      ])
      const { assets } = readExport(dist, platform)

      expect([...assets.keys()]).toEqual([LOGO, COPY])
      expect(assets.get(COPY)?.files).toEqual(assets.get(LOGO)?.files)
      expect(assets.get(COPY)?.hash).toBe(assets.get(LOGO)?.hash)
      expect(assets.get(LOGO)?.hash).not.toBeNull()
    })

    it('reports an asset when the file of one scale is missing', () => {
      write([{ id: 1, path: '/assets/a/logo.png', asset: logo(LOGO) }])
      const files = readExport(dist, platform).assets.get(LOGO)?.files ?? []
      unlinkSync(join(dist, files[1] ?? ''))
      const graph = readExport(dist, platform)

      expect(graph.problems).toEqual([
        `The export has no file for the asset ${LOGO}.`,
      ])
      expect(graph.assets.get(LOGO)).toMatchObject({
        files: [files[0], files[2]],
        bytes: 400,
        hash: null,
      })
    })

    it('reads the call of an export that is not minified', () => {
      const { files } = write([
        { id: 1, path: '/assets/a/logo.png', asset: logo(LOGO) },
      ])
      const file = join(dist, files.index ?? '')
      const code = readFileSync(file, 'utf8')
      const spaced = code
        .replace('__packager_asset:!0', '"__packager_asset": true')
        .replace(
          /\b(httpServerLocation|scales|hash|name|type|fileHashes):/g,
          ' "$1": ',
        )
      expect(spaced).toContain(' "fileHashes": [')
      writeFileSync(file, spaced)

      expect(readExport(dist, platform).assets.get(LOGO)?.bytes).toBe(600)
    })

    it('reports a call that it cannot read', () => {
      write([
        {
          id: 1,
          path: '/assets/a/logo.png',
          body: 'm.exports=r(d[0]).registerAsset({__packager_asset:!0,name:"logo"})',
        },
      ])
      const graph = readExport(dist, platform)

      expect(graph.assets.size).toBe(0)
      expect(graph.problems).toEqual([
        "Can't read the asset of module 1 (/assets/a/logo.png).",
      ])
    })

    it('skips a path in a string of app code', () => {
      write([
        { id: 1, path: '/app/a.ts', body: 'm.exports="/assets/logo.png"' },
      ])
      const graph = readExport(dist, platform)

      expect(graph.assets.size).toBe(0)
      expect(graph.problems).toEqual([])
    })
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

  describe('a flat source map', () => {
    // A module of two lines, and 20 modules in a row with no mapping: the next
    // mapping then has a number with two digits.
    const FLAT: ExportSpec = {
      bundles: [
        {
          name: 'entry',
          map: 'flat',
          scripts: [
            { path: '__prelude__', code: 'var __DEV__=false' },
            { path: '/node_modules/metro/require.js', code: 'var a=1,\nb=2' },
          ],
          modules: [
            { id: 1, path: '/app/index.tsx', deps: [2, 3], source: 'a()' },
            {
              id: 2,
              path: '/node_modules/types/index.js',
              mapped: false,
              source: 'export {}',
            },
            {
              id: 3,
              path: '/app/text.ts',
              body: 'm.exports=`one\ntwo`',
              deps: Array.from({ length: 40 }, (_, i) => 10 + i),
            },
            ...Array.from({ length: 40 }, (_, i) => ({
              id: 10 + i,
              path: `/node_modules/kit/${i}.js`,
              mapped: i >= 20,
            })),
          ],
          roots: [1],
        },
      ],
    }

    it('gives the same modules as an index source map', () => {
      const read = (folder: string, map: 'flat' | 'index') => {
        const target = join(dist, folder)
        const [bundle] = FLAT.bundles
        writeExport(target, {
          bundles: bundle ? [{ ...bundle, map }] : [],
        })
        return readExport(target)
      }
      const flat = read('flat', 'flat')
      const index = read('index', 'index')

      expect(flat.modules.size).toBe(43)
      expect([...flat.modules]).toEqual([...index.modules])
      expect(flat.bundles).toEqual(index.bundles)
      expect(flat.roots).toEqual([1])
      expect(flat.problems).toEqual([])
    })

    it.each<[string, (map: { sources: string[]; mappings: string }) => void]>([
      ['has another order', (map) => map.sources.splice(2, 0, '/app/new.ts')],
      ['has too few sources', (map) => map.sources.splice(3)],
      ['has no mappings', (map) => (map.mappings = '')],
    ])('counts the bundle as overhead when it %s', (_, change) => {
      const { files } = writeExport(dist, FLAT)
      const file = join(dist, `${files.entry}.map`)
      const map = JSON.parse(readFileSync(file, 'utf8'))
      change(map)
      writeFileSync(file, JSON.stringify(map))
      const graph = readExport(dist)

      expect(graph.modules.size).toBe(0)
      expect(graph.bundles[0]?.overhead).toBe(graph.bundles[0]?.bytes)
      expect(graph.problems).toEqual([
        expect.stringContaining("the source map doesn't match the modules"),
      ])
    })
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
