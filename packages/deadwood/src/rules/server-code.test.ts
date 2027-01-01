import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import { writeExport } from '../testing/write-export'
import { runRules } from './rule'
import { serverCode } from './server-code'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-server-code-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

/** The two renderers share React. Only the server needs module 5. */
function app({
  platform = 'web',
  path = '/node_modules/react-dom/server.browser.js',
  direct = true,
  library = false,
  entry = false,
  otherPath = '/node_modules/mail/index.js',
  padding = 6000,
} = {}) {
  writeExport(dist, {
    platform,
    bundles: [
      {
        name: 'entry',
        modules: [
          {
            id: 1,
            path: '/app/invoice.tsx',
            deps: direct ? [2, 3, 6] : [2, 6],
          },
          {
            id: 2,
            path: '/node_modules/react-dom/client.js',
            deps: [4],
            padding: 6000,
          },
          { id: 3, path, deps: [4, 5] },
          { id: 4, path: '/node_modules/react/index.js', padding: 3000 },
          { id: 5, path: '/node_modules/react-dom/cjs/server.js', padding },
          {
            id: 6,
            path: otherPath,
            deps: library ? [3] : [],
          },
        ],
        roots: entry ? [1, 3] : [1],
      },
    ],
    pages: platform === 'web' ? undefined : {},
  })
  return readExport(dist, platform)
}

it('counts only the server entry and the code that leaves with it', () => {
  const graph = app()
  const gone = removal(graph, [3])
  expect(gone.modules.map((m) => m.id)).toEqual([3, 5])
  const findings = runRules(graph, [serverCode])
  expect(findings).toHaveLength(1)
  expect(findings[0]).toMatchObject({
    subject: 'react-dom/server',
    data: { importers: ['app/invoice.tsx'] },
    chain: ['app/invoice.tsx', 'react-dom'],
    saving: { bytes: gone.bytes, gzip: gone.gzip },
  })
})

it('lists all app imports once in path order', () => {
  const graph = app({ library: true, otherPath: '/app/email.tsx' })
  const findings = runRules(graph, [serverCode])
  expect(findings).toHaveLength(1)
  expect(findings[0]?.data.importers).toEqual([
    'app/email.tsx',
    'app/invoice.tsx',
  ])
})

it.each([
  ['the server is also an entry root', { entry: true }],
  ['only a library imports the renderer', { direct: false, library: true }],
  ['both the app and a library import it', { library: true }],
  [
    'the app imports another entry',
    { path: '/node_modules/react-dom/server.node.js' },
  ],
  [
    'another package has the same file name',
    { path: '/node_modules/mail/server.browser.js' },
  ],
  ['the target is Android', { platform: 'android' }],
  ['the target is iOS', { platform: 'ios' }],
] as const)('skips the export when %s', (_, options) => {
  expect(runRules(app(options), [serverCode])).toEqual([])
})

it('skips a saving below 1 KB after gzip', () => {
  const graph = app({ padding: 1150 })
  expect(removal(graph, [3]).gzip).toBeLessThan(1024)
  expect(runRules(graph, [serverCode])).toEqual([])
})
