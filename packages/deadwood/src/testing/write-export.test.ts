import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { noise, noiseBytes, writeExport } from './write-export'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-write-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

interface IndexMapJson {
  sections: {
    offset: { line: number; column: number }
    map: { sources: string[] }
  }[]
}

describe('writeExport', () => {
  it('starts each section of the index map at the module of its file', () => {
    const { files } = writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          scripts: [{ path: '__prelude__', code: 'var x=1' }],
          modules: [
            { id: 1, path: '/app/a.ts', deps: [2] },
            { id: 2, path: '/node_modules/b/index.js' },
          ],
          roots: [1],
        },
      ],
    })
    const file = files.entry ?? ''
    const code = readFileSync(join(dist, file), 'utf8')
    const map = JSON.parse(
      readFileSync(join(dist, `${file}.map`), 'utf8'),
    ) as IndexMapJson
    const lines = code.split('\n')

    const starts = map.sections.map((s) =>
      (lines[s.offset.line] ?? '').slice(s.offset.column, s.offset.column + 30),
    )
    expect(map.sections.map((s) => s.map.sources[0])).toEqual([
      '__prelude__',
      '/app/a.ts',
      '/node_modules/b/index.js',
    ])
    expect(starts[0]).toBe('var x=1')
    expect(starts[1]).toMatch(/^__d\(function/)
    expect(code).toContain('},1,[2]);\n__d(function')
    expect(code).toContain('__r(1);\n//# sourceMappingURL=')
  })

  it('writes the require.context form with the file of each async bundle', () => {
    const { files } = writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/app?ctx=1', deps: [3], asyncDeps: { 2: 'route' } },
          ],
        },
        { name: 'route', modules: [{ id: 2, path: '/app/index.tsx' }] },
      ],
    })
    const code = readFileSync(join(dist, files.entry ?? ''), 'utf8')

    expect(code).toContain(`},1,{"0":3,"1":2,"paths":{"2":"${files.route}"}});`)
  })

  it('writes the asset files and the HTML page that loads the bundles', () => {
    const { files } = writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/a.png',
              asset: { path: '/assets/a.1.png', bytes: 10 },
            },
          ],
        },
      ],
    })

    expect(readFileSync(join(dist, '/assets/a.1.png'))).toHaveLength(10)
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toContain(
      `<script src="${files.entry}" defer></script>`,
    )
  })

  it('writes the same bytes for two assets with the same seed', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [1, 2, 3].map((id) => ({
            id,
            path: `/a${id}.png`,
            asset: {
              path: `/assets/a${id}.png`,
              bytes: 50,
              seed: id < 3 ? 7 : undefined,
            },
          })),
        },
      ],
    })
    const bytes = (id: number) => readFileSync(join(dist, `/assets/a${id}.png`))

    expect(bytes(1)).toEqual(bytes(2))
    expect(bytes(1)).not.toEqual(bytes(3))
  })

  it('writes the header of an asset first, and fills the rest of its bytes', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/a.png',
              asset: {
                path: '/assets/a.png',
                bytes: 50,
                header: Buffer.from('HEAD'),
              },
            },
          ],
        },
      ],
    })
    const file = readFileSync(join(dist, '/assets/a.png'))

    expect(file).toHaveLength(50)
    expect(file.subarray(0, 4).toString()).toBe('HEAD')
  })

  it('writes the native form of an asset, and no page, for iOS', () => {
    const { files } = writeExport(dist, {
      platform: 'ios',
      bundles: [
        {
          name: 'index',
          modules: [
            {
              id: 1,
              path: '/images/a.png',
              asset: {
                path: '/assets/images/a.png',
                bytes: 10,
                scales: [{ bytes: 20 }],
              },
            },
          ],
        },
      ],
    })
    const code = readFileSync(join(dist, files.index ?? ''), 'utf8')
    const hashes = /fileHashes:(\[[^\]]*\])/.exec(code)?.[1] ?? '[]'

    expect(code).toContain('httpServerLocation:"/assets/images"')
    expect(code).toContain('scales:[1,2],')
    expect(code).toContain('name:"a",type:"png"')
    expect(
      (JSON.parse(hashes) as string[]).map(
        (hash) => readFileSync(join(dist, 'assets', hash)).length,
      ),
    ).toEqual([10, 20])
    expect(existsSync(join(dist, 'index.html'))).toBe(false)
  })

  it('writes the baseUrl in the code and the pages, and not in the file names', () => {
    const { files } = writeExport(dist, {
      baseUrl: '/docs',
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/a.png',
              asset: { path: '/assets/a.png', bytes: 9 },
            },
            { id: 2, path: '/app?ctx=1', asyncDeps: { 3: 'lazy' } },
          ],
        },
        { name: 'lazy', modules: [{ id: 3, path: '/b.ts' }] },
      ],
      pages: { 'index.html': ['entry'] },
    })
    const code = readFileSync(join(dist, files.entry ?? ''), 'utf8')

    expect(files.entry).toMatch(/^\/_expo\//)
    expect(existsSync(join(dist, 'assets/a.png'))).toBe(true)
    expect(code).toContain('m.exports="/docs/assets/a.png"')
    expect(code).toContain(`"paths":{"3":"/docs${files.lazy}"}`)
    expect(code).toContain(`//# sourceMappingURL=/docs${files.entry}.map`)
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toContain(
      `src="/docs${files.entry}"`,
    )
  })

  it('writes no source map when asked', () => {
    const { files } = writeExport(dist, {
      bundles: [
        { name: 'entry', modules: [{ id: 1, path: '/a.ts' }], map: 'none' },
      ],
    })
    expect(existsSync(join(dist, `${files.entry}.map`))).toBe(false)
  })
})

describe('noise', () => {
  const LENGTH = 200_000

  it('gives bytes that gzip does not make smaller', () => {
    expect(gzipSync(noiseBytes(LENGTH, 1)).length).toBeGreaterThan(LENGTH)
  })

  it('gives characters that gzip makes smaller only by the size of the alphabet', () => {
    const text = noise(LENGTH, 1)

    expect(text).toMatch(/^[A-Za-z0-9+/]+$/)
    // 64 letters hold 6 of the 8 bits of a byte.
    expect(gzipSync(text).length).toBeGreaterThan(LENGTH * 0.75)
  })

  it('gives the same output for the same seed, and other output for another seed', () => {
    expect(noiseBytes(100, 1)).toEqual(noiseBytes(100, 1))
    expect(noiseBytes(100, 1)).not.toEqual(noiseBytes(100, 2))
  })
})
