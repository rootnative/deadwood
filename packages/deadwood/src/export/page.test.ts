import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DeadwoodError } from '../errors'
import { type ExportSpec, writeExport } from '../testing/write-export'
import { readPage, readPages } from './page'
import { readExport } from './read'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-page-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const ICONS = '/assets/node_modules/@scope/icons/fonts/Icons.6e43.ttf'
const SERIF = '/assets/assets/fonts/Serif.77aa.woff2'
const LOGO = '/assets/assets/logo.aa11.png'

/** Two pages. Each one loads the entry and its own route, and each route has a font. */
const APP: ExportSpec = {
  bundles: [
    {
      name: '__expo-metro-runtime',
      scripts: [{ path: '__prelude__', code: 'var __DEV__=false' }],
    },
    {
      name: 'entry',
      modules: [
        { id: 1, path: '/app?ctx=1', asyncDeps: { 2: 'index', 5: 'about' } },
      ],
      roots: [1],
    },
    {
      name: 'index',
      modules: [
        { id: 2, path: '/app/index.tsx', deps: [3, 4], padding: 800 },
        {
          id: 3,
          path: '/node_modules/@scope/icons/fonts/Icons.ttf',
          asset: { path: ICONS, bytes: 2000 },
        },
        {
          id: 4,
          path: '/assets/logo.png',
          asset: { path: LOGO, bytes: 300, form: 'uri' },
        },
      ],
    },
    {
      name: 'about',
      modules: [
        { id: 5, path: '/app/about.tsx', deps: [6] },
        {
          id: 6,
          path: '/assets/fonts/Serif.woff2',
          asset: { path: SERIF, bytes: 900 },
        },
      ],
    },
  ],
  pages: {
    'index.html': ['__expo-metro-runtime', 'index', 'entry'],
    'about.html': ['__expo-metro-runtime', 'about', 'entry'],
  },
}

describe('readPage', () => {
  it('gives the bundles of the script tags, in the order of the page', () => {
    const { files } = writeExport(dist, APP)
    const graph = readExport(dist)

    expect(readPage(graph).bundles.map((b) => b.file)).toEqual([
      files['__expo-metro-runtime'],
      files.index,
      files.entry,
    ])
    expect(readPage(graph, 'about.html').bundles.map((b) => b.file)).toEqual([
      files['__expo-metro-runtime'],
      files.about,
      files.entry,
    ])
  })

  it('gives the fonts of those bundles, and no image', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)

    expect(readPage(graph).fonts.map((f) => f.path)).toEqual([ICONS])
    expect(readPage(graph, 'about.html').fonts.map((f) => f.path)).toEqual([
      SERIF,
    ])
  })

  it('adds up the HTML, the bundles and the fonts', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)
    const page = readPage(graph)
    const html = readFileSync(join(dist, 'index.html'))

    expect(page).toMatchObject({
      file: 'index.html',
      bytes: html.length,
      gzip: gzipSync(html, { level: 6 }).length,
    })
    const parts = [page, ...page.bundles, ...page.fonts]
    expect(parts).toHaveLength(5)
    expect(page.total).toEqual({
      bytes: parts.reduce((s, p) => s + p.bytes, 0),
      gzip: parts.reduce((s, p) => s + p.gzip, 0),
    })
    expect(page.total.bytes).toBeGreaterThan(2000 + 800)
  })

  it('reads the script tags of a real page: attributes before `src`, a base URL, a CDN, a query', () => {
    const { files } = writeExport(dist, APP)
    writeFileSync(
      join(dist, 'index.html'),
      [
        '<!DOCTYPE html><html><head>',
        `<link rel="preload" href="${files.about}" as="script"/>`,
        '<script>window.__x="<script src=1>"</script>',
        '<script type="application/ld+json">{"name":"x"}</script>',
        '<script async src="https://example.com/_expo/static/js/web/entry-1.js"></script>',
        `<script defer="" src="/docs${files['__expo-metro-runtime']}"></script>`,
        `<script defer src='https://cdn.example.com${files.index}?v=2'></script>`,
        `<script defer="" src="${(files.entry ?? '').slice(1)}"></script>`,
        `<script defer="" src="${files.entry}"></script>`,
        '</head><body></body></html>',
      ].join('\n'),
    )
    const graph = readExport(dist)

    expect(readPage(graph).bundles.map((b) => b.file)).toEqual([
      files['__expo-metro-runtime'],
      files.index,
      files.entry,
    ])
  })

  it('tells the user when the export has no such page', () => {
    writeExport(dist, APP)
    const graph = readExport(dist)

    expect(() => readPage(graph, 'missing.html')).toThrow(DeadwoodError)
    expect(() => readPage(graph, 'missing.html')).toThrow(/no missing\.html/)
  })
})

describe('readPages', () => {
  it('gives each page that loads a bundle, the heaviest first', () => {
    writeExport(dist, {
      ...APP,
      pages: { ...APP.pages, 'docs/intro.html': ['entry'] },
    })
    writeFileSync(join(dist, 'verification.html'), '<html>a public file</html>')
    const pages = readPages(readExport(dist))

    expect(pages.map((p) => p.file)).toEqual([
      'index.html',
      'about.html',
      'docs/intro.html',
    ])
    expect(pages.map((p) => p.fonts.length)).toEqual([1, 1, 0])
  })

  it('gives no page for an export with no HTML', () => {
    writeExport(dist, { ...APP, pages: {} })

    expect(readPages(readExport(dist))).toEqual([])
  })
})
