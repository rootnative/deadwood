import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { type ModuleSpec, writeExport } from '../testing/write-export'
import { duplicateAsset } from './duplicate-asset'
import { type Finding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-duplicate-asset-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const MD5 = 'ab'.repeat(16)
const APP_COPY = `/assets/images/logo.${MD5}.png`
const KIT_COPY = `/assets/node_modules/ui-kit/assets/logo.${MD5}.png`

interface AppOptions {
  bytes?: number
  /** The seed of the copy in the library: 1 gives the same bytes as the app. */
  kitSeed?: number
  /** More modules. The layout imports each of them. */
  more?: ModuleSpec[]
}

/**
 * The app draws its logo, and a library draws a copy of it. The library
 * comes first in the bundle, so the reader finds its copy first.
 */
function readApp(options: AppOptions = {}): ExportGraph {
  const bytes = options.bytes ?? 4000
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
            deps: [5, 4, ...more.map((m) => m.id)],
          },
          { id: 5, path: '/node_modules/ui-kit/index.js', deps: [6] },
          {
            id: 6,
            path: '/node_modules/ui-kit/assets/logo.png',
            asset: { path: KIT_COPY, bytes, seed: options.kitSeed ?? 1 },
          },
          {
            id: 4,
            path: '/images/logo.png',
            asset: { path: APP_COPY, bytes, seed: 1 },
          },
          ...more,
        ],
        roots: [1],
      },
    ],
  })
  return readExport(dist)
}

const check = (graph: ExportGraph): Finding[] =>
  runRules(graph, [duplicateAsset])

describe('duplicate-asset', () => {
  it('finds a file that the export has two times', () => {
    const graph = readApp()
    const kit = graph.assets.get(KIT_COPY)

    expect(check(graph)).toEqual([
      {
        rule: 'duplicate-asset',
        subject: APP_COPY,
        size: { bytes: 4000, gzip: graph.assets.get(APP_COPY)?.gzip },
        saving: { bytes: 4000, gzip: kit?.gzip },
        message: 'the same file is also at node_modules/ui-kit/assets/logo.png',
        chain: ['app/_layout.tsx', 'ui-kit'],
        fix: 'Import the file from one place.',
        docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-asset.md',
        data: {
          copies: [
            { path: APP_COPY, chain: ['app/_layout.tsx', 'images/logo.png'] },
            { path: KIT_COPY, chain: ['app/_layout.tsx', 'ui-kit'] },
          ],
        },
      },
    ])
  })

  it('counts each copy but one in the saving', () => {
    const BIG = `/assets/assets/logo-big.${MD5}.png`
    const graph = readApp({
      more: [
        {
          id: 7,
          path: '/assets/logo-big.png',
          asset: { path: BIG, bytes: 4000, seed: 1 },
        },
      ],
    })
    const [found] = check(graph)
    const gzip = (path: string) => graph.assets.get(path)?.gzip ?? 0

    expect(found?.subject).toBe(BIG)
    expect(found?.message).toBe(
      'the same file is also at images/logo.png, node_modules/ui-kit/assets/logo.png',
    )
    expect(found?.saving.gzip).toBe(gzip(APP_COPY) + gzip(KIT_COPY))
  })

  it('finds nothing for two files of one name with other bytes', () => {
    expect(check(readApp({ kitSeed: 2 }))).toEqual([])
  })

  it('finds nothing for one file that two modules use', () => {
    const graph = readApp({
      kitSeed: 2,
      more: [
        {
          id: 7,
          path: '/images/logo.png?v=2',
          asset: { path: APP_COPY, bytes: 4000, seed: 1 },
        },
      ],
    })

    expect(graph.assets.get(APP_COPY)?.modules).toEqual([4, 7])
    expect(check(graph)).toEqual([])
  })

  it('finds nothing when the saving is under 1 KB', () => {
    expect(check(readApp({ bytes: 900 }))).toEqual([])
  })
})
