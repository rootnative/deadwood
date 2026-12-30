import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import { type ModuleSpec, writeExport } from '../testing/write-export'
import { createContext, runRules } from './rule'
import { testCode } from './test-code'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-test-code-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

function app(modules: ModuleSpec[], platform = 'web') {
  writeExport(dist, {
    platform,
    bundles: [{ name: 'entry', modules, roots: [1] }],
  })
  return readExport(dist, platform)
}

function withFile(path: string, padding = 4000, platform = 'web') {
  return app(
    [
      { id: 1, path: '/App.tsx', deps: [2] },
      { id: 2, path, padding },
    ],
    platform,
  )
}

describe('test-code', () => {
  it.each([
    '/src/Button.test.tsx',
    '/src/Button.spec.web.tsx',
    '/src/Button.stories.tsx',
    '/__tests__/buttons/render.ts',
    '/src/__mocks__/storage.js',
    'src\\__tests__\\buttons.ts',
  ])('finds %s in the web build', (path) => {
    const graph = withFile(path)
    const { bytes, gzip } = removal(graph, [2])

    expect(gzip).toBeGreaterThan(1024)
    expect(runRules(graph, [testCode])).toMatchObject([
      {
        rule: 'test-code',
        subject: path,
        chain: ['App.tsx'],
        saving: { bytes, gzip },
      },
    ])
  })

  it('points to the app file that imports a story, even with a shorter route to a test', () => {
    const graph = app([
      { id: 1, path: '/app?ctx=1', deps: [2, 3] },
      { id: 2, path: '/app/Home.test.tsx', deps: [5] },
      { id: 3, path: '/app/Home.tsx', deps: [4] },
      { id: 4, path: '/src/gallery.ts', deps: [5] },
      { id: 5, path: '/src/Button.stories.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/src/Button.stories.tsx',
        chain: ['app/Home.tsx', 'src/gallery.ts'],
        fix: expect.stringContaining(
          'Remove the import of src/Button.stories.tsx from src/gallery.ts',
        ),
      },
    ])
  })

  it('counts two small tests and their shared fixture in one saving', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2, 3, 5] },
      { id: 2, path: '/z.test.ts', padding: 400, deps: [4, 5] },
      { id: 3, path: '/a.spec.ts', padding: 400, deps: [4] },
      { id: 4, path: '/fixtures.ts', padding: 4000 },
      { id: 5, path: '/shared.ts', padding: 4000 },
      { id: 6, path: '/unused.test.ts', padding: 4000 },
    ])
    const gone = removal(graph, [2, 3])

    expect(removal(graph, [2]).gzip).toBeLessThan(1024)
    expect(removal(graph, [3]).gzip).toBeLessThan(1024)
    expect(gone.gzip).toBeGreaterThan(1024)
    expect(testCode.check(createContext(graph))).toMatchObject([
      {
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: { files: ['/a.spec.ts', '/z.test.ts'] },
      },
    ])
  })

  it('gives no import to remove when the router picks up a test', () => {
    const graph = app([
      { id: 1, path: '/app?ctx=1', deps: [2] },
      { id: 2, path: '/app/Home.test.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/app/Home.test.tsx',
        chain: ['app/Home.test.tsx'],
        fix: 'Keep test files out of the web build.',
      },
    ])
  })

  it('counts the whole library that two test files share in one removal', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2, 3] },
      { id: 2, path: '/src/Cart.test.tsx', padding: 400, deps: [4] },
      { id: 3, path: '/src/Checkout.spec.tsx', padding: 400, deps: [4] },
      { id: 4, path: '/node_modules/kit/index.js', padding: 8000 },
    ])
    const gone = removal(graph, [2, 3])
    const library = graph.modules.get(4)

    expect(library?.bytes).toBeGreaterThan(8000)
    expect(removal(graph, [2]).gzip).toBeLessThan(1024)
    expect(removal(graph, [3]).gzip).toBeLessThan(1024)
    expect(gone.modules.map((m) => m.id)).toEqual([2, 3, 4])
    expect(testCode.check(createContext(graph))).toMatchObject([
      {
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
      },
    ])
  })

  it.each([
    '/src/Button.tsx',
    '/src/Button.test.tsx/index.ts',
    '/src/__tests__helpers/button.ts',
    '/src/__mocks__.ts',
    '/app/latest.tsx',
    '/app/test.tsx',
    '/node_modules/kit/Button.test.tsx',
    '/node_modules/@scope/kit/__mocks__/storage.ts',
  ])('skips %s', (path) => {
    expect(runRules(withFile(path), [testCode])).toEqual([])
  })

  it.each(['ios', 'android'])('skips the %s export', (platform) => {
    const graph = withFile('/Button.test.tsx', 4000, platform)
    expect(runRules(graph, [testCode])).toEqual([])
  })

  it('skips a saving just below 1 KB after gzip', () => {
    const graph = withFile('/Button.test.tsx', 1250)
    const { bytes, gzip } = removal(graph, [2])

    expect(bytes).toBeGreaterThan(1024)
    expect(gzip).toBeLessThan(1024)
    expect(runRules(graph, [testCode])).toEqual([])
  })
})
