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
    '/src/Button.test.js',
    '/src/Button.stories.jsx',
    '/src/Button.spec.ts',
    '/src/Button.test.tsx',
    '/src/Button.spec.web.tsx',
    '/src/Button.stories.tsx',
    '/src/Button.test.mjs',
    '/src/Button.spec.cjs',
    '/src/Button.test.mts',
    '/src/Button.spec.cts',
    '/__tests__/buttons/render.ts',
    '/__tests__/fixtures/data.json',
    '/src/__mocks__/storage.js',
    '/src/__mocks__/logo.png',
    'src\\__tests__\\buttons.ts',
  ])('finds %s in the app', (path) => {
    const graph = withFile(path)
    const { bytes, gzip } = removal(graph, [2])

    expect(gzip).toBeGreaterThan(1024)
    expect(runRules(graph, [testCode])).toMatchObject([
      {
        rule: 'test-code',
        subject: path,
        message: 'a test file in the app',
        chain: ['App.tsx'],
        saving: { bytes, gzip },
      },
    ])
  })

  it('gives both steps when the app imports a story and the router loads a test', () => {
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
        message: 'one of 2 test files in the app',
        chain: ['app/Home.tsx', 'src/gallery.ts'],
        fix: 'Remove the import of src/Button.stories.tsx from src/gallery.ts. Move app/Home.test.tsx out of the app folder.',
        data: { files: ['/app/Home.test.tsx', '/src/Button.stories.tsx'] },
      },
    ])
  })

  it('ends at the app file that loads stories with require.context', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2] },
      { id: 2, path: '/.storybook/storybook.requires.ts', deps: [3] },
      { id: 3, path: '/components?ctx=abc', deps: [4, 5] },
      { id: 4, path: '/components/Button.stories.tsx', padding: 4000 },
      { id: 5, path: '/components/Input.stories.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/components/Button.stories.tsx',
        chain: ['App.tsx', '.storybook/storybook.requires.ts'],
        fix: 'Remove the require.context that loads components/Button.stories.tsx from .storybook/storybook.requires.ts.',
      },
    ])
  })

  it('counts the require.context calls when one file makes more than one', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2] },
      { id: 2, path: '/.storybook/storybook.requires.ts', deps: [3, 4] },
      { id: 3, path: '/components?ctx=abc', deps: [5] },
      { id: 4, path: '/screens?ctx=def', deps: [6] },
      { id: 5, path: '/components/Button.stories.tsx', padding: 4000 },
      { id: 6, path: '/screens/Home.stories.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        chain: ['App.tsx', '.storybook/storybook.requires.ts'],
        fix: 'Remove the 2 require.context calls that load test files from .storybook/storybook.requires.ts.',
      },
    ])
  })

  it('keeps a require.context that also loads files the app needs', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2] },
      { id: 2, path: '/src/registry.ts', deps: [3] },
      { id: 3, path: '/src/components?ctx=abc', deps: [4, 5] },
      { id: 4, path: '/src/components/Button.tsx', padding: 4000 },
      { id: 5, path: '/src/components/Button.stories.tsx', padding: 4000 },
    ])
    const { bytes, gzip } = removal(graph, [5])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/src/components/Button.stories.tsx',
        chain: ['App.tsx', 'src/registry.ts'],
        fix: 'Change the filter of the require.context in src/registry.ts to leave out the test files.',
        saving: { bytes, gzip },
      },
    ])
  })

  it('gives both steps for a filter and a test import in another file', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2, 8] },
      { id: 2, path: '/src/registry.ts', deps: [3, 4] },
      { id: 3, path: '/src/components?ctx=abc', deps: [5, 6] },
      { id: 4, path: '/src/screens?ctx=def', deps: [7] },
      { id: 5, path: '/src/components/Button.stories.tsx', padding: 4000 },
      { id: 6, path: '/src/components/Button.tsx' },
      { id: 7, path: '/src/screens/Home.stories.tsx', padding: 4000 },
      { id: 8, path: '/src/demo.ts', deps: [9] },
      { id: 9, path: '/src/__mocks__/users.ts', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        fix: 'Change the filters of the 2 require.context calls in src/registry.ts to leave out the test files. Remove all other test imports in the app.',
      },
    ])
  })

  it('removes a lazy require.context that loads only stories', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2] },
      { id: 2, path: '/.storybook/storybook.requires.ts', deps: [3] },
      { id: 3, path: '/components?ctx=abc', deps: [4, 5] },
      { id: 4, path: '/node_modules/expo/async-require.js' },
      { id: 5, path: '/components/Button.stories.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        fix: 'Remove the require.context that loads components/Button.stories.tsx from .storybook/storybook.requires.ts.',
      },
    ])
  })

  it('names the context call and the test route when both load matches', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2, 6] },
      { id: 2, path: '/.storybook/storybook.requires.ts', deps: [3] },
      { id: 3, path: '/components?ctx=abc', deps: [4, 5] },
      { id: 4, path: '/components/Button.stories.tsx', padding: 4000 },
      { id: 5, path: '/components/Input.stories.tsx', padding: 4000 },
      {
        id: 6,
        path: '/node_modules/expo-router/entry.js',
        deps: [7],
      },
      { id: 7, path: '/app?ctx=1', deps: [8] },
      { id: 8, path: '/app/index.test.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        chain: ['App.tsx', '.storybook/storybook.requires.ts'],
        fix: 'Remove the require.context that loads components/Button.stories.tsx from .storybook/storybook.requires.ts. Move app/index.test.tsx out of the app folder.',
        data: {
          files: [
            '/app/index.test.tsx',
            '/components/Button.stories.tsx',
            '/components/Input.stories.tsx',
          ],
        },
      },
    ])
  })

  it('follows the screen to a shared importer even when the test comes first', () => {
    const graph = app([
      { id: 1, path: '/app?ctx=1', deps: [2, 3] },
      { id: 2, path: '/app/Home.test.tsx', deps: [4] },
      { id: 3, path: '/app/Home.tsx', deps: [4] },
      { id: 4, path: '/src/shared.ts', deps: [5] },
      { id: 5, path: '/src/Button.stories.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/src/Button.stories.tsx',
        chain: ['app/Home.tsx', 'src/shared.ts'],
      },
    ])
    expect(createContext(graph).chain([4])).toEqual([
      'app/Home.test.tsx',
      'src/shared.ts',
    ])
  })

  it('shows the size of the story and counts its library only in the saving', () => {
    const graph = app([
      { id: 1, path: '/App.tsx', deps: [2] },
      { id: 2, path: '/src/gallery.ts', deps: [3] },
      { id: 3, path: '/src/Button.stories.tsx', deps: [4] },
      { id: 4, path: '/node_modules/kit/index.js', padding: 8000 },
    ])
    const story = graph.modules.get(3)
    const gone = removal(graph, [3])

    expect(gone.gzip).toBeGreaterThan(1024)
    expect(runRules(graph, [testCode])).toMatchObject([
      {
        size: { bytes: story?.bytes, gzip: story?.gzip },
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        chain: ['App.tsx', 'src/gallery.ts'],
        fix: 'Remove the import of src/Button.stories.tsx from src/gallery.ts.',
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
        fix: 'Remove the import of z.test.ts from App.tsx and all other test imports in the app.',
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: { files: ['/a.spec.ts', '/z.test.ts'] },
      },
    ])
  })

  it('points to the test itself when the router picks it up as a screen', () => {
    const graph = app([
      { id: 1, path: '/app?ctx=1', deps: [2] },
      { id: 2, path: '/app/index.test.tsx', padding: 4000 },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/app/index.test.tsx',
        chain: ['app/index.test.tsx'],
        fix: 'Move it out of the app folder.',
      },
    ])
  })

  it('stops at the first test route when one route imports another', () => {
    const graph = app([
      { id: 1, path: '/app?ctx=1', deps: [3, 4] },
      { id: 2, path: '/app/nested/index.test.tsx', padding: 4000 },
      { id: 3, path: '/app/Home.test.tsx', deps: [2] },
      { id: 4, path: '/app/nested?ctx=2', deps: [2] },
    ])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/app/Home.test.tsx',
        chain: ['app/Home.test.tsx'],
        fix: 'Move the test files out of the app folder.',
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
    '/src/openapi.spec.json',
    '/src/Button.test.css',
    '/src/Button.stories.png',
    '/src/Button.spec.web.tsx.map',
    '/src/Button.test.tsx/index.ts',
    'src\\Button.spec.web.tsx\\index.ts',
    '/src/__tests__helpers/button.ts',
    '/src/__mocks__.ts',
    '/app/latest.tsx',
    '/app/test.tsx',
    '/node_modules/kit/Button.test.tsx',
    '/node_modules/@scope/kit/__mocks__/storage.ts',
  ])('skips %s', (path) => {
    expect(runRules(withFile(path), [testCode])).toEqual([])
  })

  it.each(['ios', 'android'])('finds a test in the %s export', (platform) => {
    const graph = withFile('/Button.test.tsx', 4000, platform)
    const { bytes, gzip } = removal(graph, [2])

    expect(runRules(graph, [testCode])).toMatchObject([
      {
        subject: '/Button.test.tsx',
        message: 'a test file in the app',
        chain: ['App.tsx'],
        fix: 'Remove the import of Button.test.tsx from App.tsx.',
        saving: { bytes, gzip },
      },
    ])
  })

  it('skips a saving just below 1 KB after gzip', () => {
    const graph = withFile('/Button.test.tsx', 1250)
    const { bytes, gzip } = removal(graph, [2])

    expect(bytes).toBeGreaterThan(1024)
    expect(gzip).toBeLessThan(1024)
    expect(runRules(graph, [testCode])).toEqual([])
  })
})
