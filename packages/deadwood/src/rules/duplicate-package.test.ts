import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { writeExport } from '../testing/write-export'
import { type Finding, runRules } from './rule'
import { duplicatePackage } from './duplicate-package'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-duplicate-package-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

/**
 * The app imports a package from `first` (modules 4 and 5), and imports
 * `a`, which imports a package from `second` (module 7).
 */
function readApp(first: string, second: string, sizes = [6000, 3000]) {
  writeExport(dist, {
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3] },
          { id: 3, path: '/app/_layout.tsx', deps: [4, 6] },
          { id: 4, path: `${first}/index.js`, deps: [5], padding: sizes[0] },
          { id: 5, path: `${first}/lib.js`, padding: 100 },
          { id: 6, path: '/node_modules/a/index.js', deps: [7] },
          { id: 7, path: `${second}/extra.js`, padding: sizes[1] },
        ],
        roots: [1],
      },
    ],
  })
  return readExport(dist)
}

const check = (graph: ExportGraph): Finding[] =>
  runRules(graph, [duplicatePackage])

const sizeOf = (graph: ExportGraph, ids: number[]) => {
  const modules = ids.map((id) => graph.modules.get(id))
  return {
    bytes: modules.reduce((sum, m) => sum + (m?.bytes ?? 0), 0),
    gzip: modules.reduce((sum, m) => sum + (m?.gzip ?? 0), 0),
  }
}

describe('duplicate-package', () => {
  it('finds a package with a nested copy', () => {
    const graph = readApp('/node_modules/b', '/node_modules/a/node_modules/b')
    const gone = removal(graph, [7])

    expect(check(graph)).toEqual([
      {
        rule: 'duplicate-package',
        subject: 'b',
        size: sizeOf(graph, [4, 5, 7]),
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        message:
          'the export has 2 copies, node_modules/b and node_modules/a/node_modules/b',
        chain: ['app/_layout.tsx', 'a', 'b'],
        fix: 'Use one version of b: align the versions of the packages that need it, or set an override.',
        docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-package.md',
        data: {
          sameCode: false,
          copies: [
            {
              folder: 'node_modules/b',
              version: null,
              modules: 2,
              ...sizeOf(graph, [4, 5]),
              chain: ['app/_layout.tsx', 'b'],
            },
            {
              folder: 'node_modules/a/node_modules/b',
              version: null,
              modules: 1,
              ...sizeOf(graph, [7]),
              chain: ['app/_layout.tsx', 'a', 'b'],
            },
          ],
        },
      },
    ])
  })

  describe('copies with the same code', () => {
    type Files = Record<string, string | null>

    /** The app imports one copy of `b` for each item: its files, with their sources. */
    function readCopies(...copies: Files[]) {
      const modules = copies.flatMap((files, i) =>
        Object.entries(files).map(([file, source], j) => ({
          id: 10 * (i + 1) + j,
          path: `/node_modules/${i === 0 ? '' : `a${i}/node_modules/`}b/${file}`,
          // The largest copy comes first, so the first one is larger.
          padding: 3000 - i * 100,
          source,
        })),
      )
      writeExport(dist, {
        bundles: [
          {
            name: 'entry',
            modules: [
              { id: 1, path: '/app/index.tsx', deps: modules.map((m) => m.id) },
              ...modules,
            ],
            roots: [1],
          },
        ],
      })
      return check(readExport(dist))[0]
    }

    it('says so, and asks for one copy', () => {
      const found = readCopies({ 'index.js': 'one' }, { 'index.js': 'one' })

      expect(found?.message).toBe(
        'the export has 2 copies of the same code, node_modules/b and node_modules/a1/node_modules/b',
      )
      expect(found?.fix).toBe(
        'Install b one time: set an override, or dedupe the lockfile.',
      )
      expect(found?.data.sameCode).toBe(true)
    })

    it('says so when a copy has only a part of the files', () => {
      const found = readCopies(
        { 'index.js': 'one', 'lib.js': 'two' },
        { 'lib.js': 'two' },
      )

      expect(found?.data.sameCode).toBe(true)
    })

    it.each<[string, Files[]]>([
      ['a file has other code', [{ 'a.js': 'one' }, { 'a.js': 'two' }]],
      [
        'one of two files has other code',
        [
          { 'a.js': 'one', 'b.js': 'two' },
          { 'a.js': 'one', 'b.js': 'three' },
        ],
      ],
      [
        'one of three copies has other code',
        [{ 'a.js': 'one' }, { 'a.js': 'one' }, { 'a.js': 'two' }],
      ],
      [
        'a copy has a file that the largest copy does not have',
        [{ 'a.js': 'one', 'b.js': 'two' }, { 'c.js': 'one' }],
      ],
      ['the source is unknown', [{ 'a.js': null }, { 'a.js': null }]],
    ])('does not say so when %s', (_, copies) => {
      const found = readCopies(...copies)

      expect(found?.data.sameCode).toBe(false)
      expect(found?.message).toContain(' copies, node_modules/')
      expect(found?.fix).toMatch(/^Use one version of b: /)
    })
  })

  it('compares the code of two pnpm store folders', () => {
    const copy = (id: number, version: string, padding: number) => ({
      id,
      path: `/node_modules/.pnpm/b@${version}/node_modules/b/index.js`,
      source: 'one',
      padding,
    })
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/app/index.tsx', deps: [2, 3] },
            copy(2, '2.0.1', 3100),
            copy(3, '2.0.0', 3000),
          ],
          roots: [1],
        },
      ],
    })

    expect(check(readExport(dist))[0]?.message).toBe(
      'the export has 2 copies of the same code, 2.0.1 and 2.0.0',
    )
  })

  it('gives the versions of two pnpm store folders, with their peers', () => {
    const graph = readApp(
      '/node_modules/.pnpm/b@2.0.0(react@19.0.0)/node_modules/b',
      '/node_modules/.pnpm/b@1.0.0_react@18.2.0/node_modules/b',
    )

    expect(check(graph)[0]?.message).toBe(
      'the export has 2 copies, 2.0.0 and 1.0.0',
    )
  })

  it('finds a scoped package', () => {
    const graph = readApp(
      '/node_modules/.pnpm/@scope+b@1.2.3/node_modules/@scope/b',
      '/node_modules/a/node_modules/@scope/b',
    )
    const [found] = check(graph)

    expect(found?.subject).toBe('@scope/b')
    expect(found?.message).toBe(
      'the export has 2 copies, 1.2.3 and node_modules/a/node_modules/@scope/b',
    )
  })

  it('gives no version from the store folder of another package', () => {
    const graph = readApp(
      '/node_modules/b',
      '/node_modules/.pnpm/a@1.0.0/node_modules/b',
    )

    expect(check(graph)[0]?.message).toBe(
      'the export has 2 copies, node_modules/b and node_modules/.pnpm/a@1.0.0/node_modules/b',
    )
  })

  it('keeps the largest copy, and saves the others', () => {
    const graph = readApp(
      '/node_modules/b',
      '/node_modules/a/node_modules/b',
      [1500, 8000],
    )
    const [found] = check(graph)

    expect(found?.message).toBe(
      'the export has 2 copies, node_modules/a/node_modules/b and node_modules/b',
    )
    expect(found?.saving.gzip).toBe(removal(graph, [4, 5]).gzip)
  })

  it('finds nothing for a package in one folder', () => {
    expect(check(readApp('/node_modules/b', '/node_modules/b'))).toEqual([])
  })

  it('finds nothing for two packages with the same file names', () => {
    expect(check(readApp('/node_modules/b', '/node_modules/c'))).toEqual([])
  })

  it('finds nothing when the saving is under 1 KB', () => {
    const graph = readApp(
      '/node_modules/b',
      '/node_modules/a/node_modules/b',
      [6000, 300],
    )

    expect(check(graph)).toEqual([])
  })
})
