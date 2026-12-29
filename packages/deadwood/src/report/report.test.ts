import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readExport } from '../export/read'
import { rules } from '../rules/index'
import { type Rule, runRules } from '../rules/rule'
import { type ExportSpec, writeExport } from '../testing/write-export'
import { buildReport } from './report'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-report-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const FONT = '/assets/node_modules/@scope/icons/fonts/Icons.6e43.ttf'
const LOGO = '/assets/assets/logo.aa11.png'

/** The layout draws an icon through a button of the app, and through a UI library. */
const APP: ExportSpec = {
  bundles: [
    {
      name: 'entry',
      modules: [
        { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2, 3] },
        { id: 2, path: '/node_modules/react/index.js', padding: 3000 },
        { id: 3, path: '/app?ctx=1', asyncDeps: { 4: 'layout' } },
      ],
      roots: [1],
    },
    {
      name: 'layout',
      modules: [
        { id: 4, path: '/app/_layout.tsx', deps: [2, 5, 6, 7], padding: 300 },
        { id: 5, path: '/components/button.tsx', deps: [8] },
        {
          id: 6,
          path: '/assets/logo.png',
          asset: { path: LOGO, bytes: 400, form: 'uri' },
        },
        {
          id: 7,
          path: '/node_modules/ui-kit/index.js',
          deps: [8, 10],
          padding: 1000,
        },
        { id: 8, path: '/node_modules/@scope/icons/index.js', deps: [9] },
        {
          id: 9,
          path: '/node_modules/@scope/icons/fonts/Icons.ttf',
          asset: { path: FONT, bytes: 6000 },
        },
        { id: 10, path: '/node_modules/ui-kit/theme.js' },
      ],
    },
  ],
  pages: { 'index.html': ['layout', 'entry'] },
}

function report() {
  writeExport(dist, APP)
  const graph = readExport(dist)
  return { graph, report: buildReport(graph) }
}

describe('buildReport', () => {
  it('adds up the bundles and the assets of the export', () => {
    const { graph, report: r } = report()
    const font = graph.assets.get(FONT)
    const logo = graph.assets.get(LOGO)
    if (!font || !logo) throw new Error('no asset')

    expect(r.platform).toBe('web')
    expect(r.bundles).toEqual({
      count: 2,
      bytes: graph.bundles.reduce((s, b) => s + b.bytes, 0),
      gzip: graph.bundles.reduce((s, b) => s + b.gzip, 0),
    })
    expect(r.assets).toEqual({
      count: 2,
      bytes: 6400,
      gzip: font.gzip + logo.gzip,
    })
    expect(r.total).toEqual({
      bytes: r.bundles.bytes + r.assets.bytes,
      gzip: r.bundles.gzip + r.assets.gzip,
    })
    expect(r.readProblems).toEqual([])
  })

  it('gives one item for each package, for each asset and for the app', () => {
    const { report: r } = report()

    expect(r.items.map((i) => `${i.kind} ${i.name}`).sort()).toEqual([
      'app app',
      `asset ${LOGO}`,
      `asset ${FONT}`,
      'package @scope/icons',
      'package expo-router',
      'package react',
      'package ui-kit',
    ])
    const item = (name: string) => r.items.find((i) => i.name === name)
    // The app has its route list too, and the module of its logo.
    expect(item('app')?.moduleCount).toBe(4)
    expect(item('ui-kit')?.moduleCount).toBe(2)
    expect(item(FONT)).toMatchObject({ bytes: 6000, moduleCount: 1 })
  })

  it('gives the heaviest item first, with its part of the export', () => {
    const { report: r } = report()

    expect(r.items.slice(0, 3).map((i) => i.name)).toEqual([
      FONT,
      'react',
      'ui-kit',
    ])
    for (const [i, item] of r.items.entries()) {
      expect(item.gzip).toBeGreaterThanOrEqual(r.items[i + 1]?.gzip ?? 0)
      expect(item.share).toBeCloseTo(item.gzip / r.total.gzip, 3)
    }
    expect(r.items[0]?.share).toBeGreaterThan(0.3)
    expect(r.items.reduce((s, i) => s + i.share, 0)).toBeLessThanOrEqual(1.001)
  })

  it('gives each item the import that brings it into the export', () => {
    const { report: r } = report()
    const chain = (name: string) => r.items.find((i) => i.name === name)?.chain

    expect(chain(FONT)).toEqual([
      'app/_layout.tsx',
      'components/button.tsx',
      '@scope/icons',
    ])
    expect(chain('@scope/icons')).toEqual(chain(FONT))
    expect(chain(LOGO)).toEqual(['app/_layout.tsx', 'assets/logo.png'])
    expect(chain('ui-kit')).toEqual(['app/_layout.tsx', 'ui-kit'])
    expect(chain('react')).toEqual(['expo-router', 'react'])
    expect(chain('expo-router')).toEqual(['expo-router'])
    expect(chain('app')).toEqual([])
  })

  it('gives the weight of each page in its parts', () => {
    const { graph, report: r } = report()
    const font = graph.assets.get(FONT)
    if (!font) throw new Error('no font')

    expect(r.pages).toHaveLength(1)
    const [page] = r.pages
    expect(page).toMatchObject({
      file: 'index.html',
      scripts: { count: 2, bytes: r.bundles.bytes, gzip: r.bundles.gzip },
      fonts: { count: 1, bytes: 6000, gzip: font.gzip },
    })
    expect(page?.gzip).toBe((page?.html.gzip ?? 0) + r.bundles.gzip + font.gzip)
  })

  it('checks the export with all the rules by default', () => {
    const { report: r } = report()

    expect(r.rules).toEqual(rules.map((rule) => rule.id))
    // The font of the icons has no glyph map, so it isn't an icon font.
    expect(r.findings).toEqual([])
  })

  it('gives what the rules of the options find', () => {
    const { graph } = report()
    const custom: Rule = {
      id: 'custom',
      title: 'Finds React',
      docs: 'https://example.com/custom',
      check: () => [
        {
          subject: 'react',
          size: { bytes: 10, gzip: 5 },
          message: 'React is here',
          chain: ['expo-router', 'react'],
          fix: 'Drop React.',
          saving: { bytes: 10, gzip: 5 },
        },
      ],
    }
    const r = buildReport(graph, { rules: [custom] })

    expect(r.rules).toEqual(['custom'])
    expect(r.findings).toHaveLength(1)
    expect(r.findings).toEqual(runRules(graph, [custom]))
  })

  it('has no budget when the options give none', () => {
    expect(report().report).not.toHaveProperty('budget')
  })

  it('measures the heaviest page for a budget', () => {
    writeExport(dist, {
      ...APP,
      pages: { 'light.html': ['entry'], 'index.html': ['layout', 'entry'] },
    })
    const graph = readExport(dist)
    const heaviest = buildReport(graph).pages[0]
    if (!heaviest) throw new Error('no page')

    expect(heaviest.file).toBe('index.html')
    expect(buildReport(graph, { budget: heaviest.gzip - 1 }).budget).toEqual({
      limit: heaviest.gzip - 1,
      page: 'index.html',
      gzip: heaviest.gzip,
      over: true,
    })
    // A page of the size of the budget is in the budget.
    expect(buildReport(graph, { budget: heaviest.gzip }).budget).toMatchObject({
      page: 'index.html',
      over: false,
    })
  })

  it('measures the bundles and the assets when the export has no page', () => {
    writeExport(dist, { ...APP, pages: {} })
    const graph = readExport(dist)
    const { total } = buildReport(graph)

    expect(buildReport(graph, { budget: total.gzip - 1 }).budget).toEqual({
      limit: total.gzip - 1,
      page: null,
      gzip: total.gzip,
      over: true,
    })
    expect(buildReport(graph, { budget: total.gzip }).budget?.over).toBe(false)
  })

  it('gives the same report for the same export', () => {
    const { graph, report: r } = report()

    expect(buildReport(graph)).toEqual(r)
    expect(JSON.stringify(buildReport(readExport(dist)))).toBe(
      JSON.stringify(r),
    )
  })

  it('keeps the problems of the reader', () => {
    writeExport(dist, {
      bundles: [
        { name: 'entry', modules: [{ id: 1, path: '/app/a.ts', deps: [9] }] },
      ],
    })
    const r = buildReport(readExport(dist))

    expect(r.readProblems).toEqual([
      'Module 1 (/app/a.ts) needs module 9, which no bundle has.',
    ])
    // No root runs the module, so it has no chain.
    expect(r.items).toMatchObject([{ kind: 'app', moduleCount: 1, chain: [] }])
  })
})
