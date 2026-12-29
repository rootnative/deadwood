import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { type ModuleSpec, writeExport } from '../testing/write-export'
import { type Finding, runRules } from './rule'
import { wholeLibrary } from './whole-library'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-whole-library-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const BARREL = 10
const ENTRY = '/node_modules/ui-kit/dist/index.js'
const idOf = (i: number) => 100 + i
const fileOf = (i: number) => `/node_modules/ui-kit/dist/c${i}.js`

type Style = 'from' | 'import' | 'star' | 'commonjs'

interface KitOptions {
  /** The source of `app/_layout.tsx`. */
  layout: string
  style?: Style
  count?: number
  padding?: number
  entry?: string
  /** More modules. The layout imports each of them. */
  more?: ModuleSpec[]
}

/** `dir` is the folder of the components, from the folder of the barrel. */
function barrelSource(style: Style, count: number, dir: string): string {
  const all = Array.from({ length: count }, (_, i) => i)
  if (style === 'from') {
    return all.map((i) => `export { C${i} } from '${dir}c${i}.js';`).join('\n')
  }
  if (style === 'star') {
    return all.map((i) => `export * from '${dir}c${i}';`).join('\n')
  }
  if (style === 'commonjs') {
    return [
      ...all.map(
        (i) =>
          `Object.defineProperty(exports, "C${i}", {\n  enumerable: true,\n  get: function () {\n    return _C${i}.default;\n  }\n});`,
      ),
      ...all.map(
        (i) => `var _C${i} = _interopRequireDefault(require("${dir}c${i}"));`,
      ),
      `function _interopRequireDefault(obj) { return obj }`,
    ].join('\n')
  }
  return [
    ...all.map((i) => `import {\n  C${i}\n} from "${dir}c${i}.js";`),
    `export {\n${all.map((i) => `  C${i}`).join(',\n')}\n};`,
  ].join('\n')
}

/**
 * The layout imports a barrel of 30 components. The barrel lists its
 * dependencies in the reverse order of its source, as Metro can.
 */
function readApp(options: KitOptions): ExportGraph {
  const count = options.count ?? 30
  const more = options.more ?? []
  const components = Array.from({ length: count }, (_, i) => i)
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
            deps: [BARREL, ...more.map((m) => m.id)],
            source: options.layout,
          },
          {
            id: BARREL,
            path: options.entry ?? ENTRY,
            deps: components.map(idOf).reverse(),
            source: barrelSource(
              options.style ?? 'from',
              count,
              options.entry?.includes('/icons/') ? '../' : './',
            ),
          },
          ...components.map((i) => ({
            id: idOf(i),
            path: fileOf(i),
            source: `export const C${i} = () => null`,
            padding: options.padding ?? 800,
          })),
          ...more,
        ],
        roots: [1],
      },
    ],
  })
  return readExport(dist)
}

const check = (graph: ExportGraph): Finding[] => runRules(graph, [wholeLibrary])

describe('whole-library', () => {
  it('finds a barrel where the app imports a few of the names', () => {
    const graph = readApp({ layout: `import { C3, C7 } from 'ui-kit'` })
    const gone = removal(graph, [BARREL], [idOf(3), idOf(7)])
    const kit = [...graph.modules.values()].filter(
      (m) => m.package === 'ui-kit',
    )

    expect(check(graph)).toEqual([
      {
        rule: 'whole-library',
        subject: 'ui-kit',
        size: {
          bytes: kit.reduce((sum, m) => sum + m.bytes, 0),
          gzip: kit.reduce((sum, m) => sum + m.gzip, 0),
        },
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        message: 'the app imports 2 of its 30 exports',
        chain: ['app/_layout.tsx', 'ui-kit'],
        fix: 'Import the 2 names from their own files, if the package has an entry for each, or turn on tree shaking in Expo.',
        docs: 'https://rootnative.org/deadwood/rules/whole-library/',
        data: {
          usedExports: ['C3', 'C7'],
          exportCount: 30,
          entry: ENTRY,
          keptFiles: [fileOf(3), fileOf(7)],
        },
      },
    ])
    expect(gone.modules).toHaveLength(29)
  })

  it.each<Style>(['import', 'star', 'commonjs'])(
    'reads a barrel that re-exports in the %s style',
    (style) => {
      const graph = readApp({
        layout: `import { C3, C7 } from 'ui-kit'`,
        style,
      })
      const [found] = check(graph)

      expect(found?.message).toBe('the app imports 2 of its 30 exports')
      expect(found?.data.keptFiles).toEqual([fileOf(3), fileOf(7)])
    },
  )

  it('counts the names of each file of the app, and not the types', () => {
    const graph = readApp({
      layout: [
        `import { C3, type C4Props } from 'ui-kit'`,
        `import type { C5 } from 'ui-kit'`,
      ].join('\n'),
      more: [
        {
          id: 20,
          path: '/app/screen.tsx',
          deps: [BARREL],
          source: `import { C9 } from 'ui-kit'`,
        },
      ],
    })

    expect(check(graph)[0]?.data.usedExports).toEqual(['C3', 'C9'])
  })

  it('finds a barrel with another name than index', () => {
    const entry = '/node_modules/ui-kit/dist/Kit.js'
    const graph = readApp({ layout: `import { C3 } from 'ui-kit'`, entry })

    expect(check(graph)[0]?.data).toMatchObject({ usedExports: ['C3'], entry })
  })

  it('finds nothing when another package imports the barrel too', () => {
    const graph = readApp({
      layout: `import { C3 } from 'ui-kit'`,
      more: [
        {
          id: 20,
          path: '/node_modules/other/index.js',
          deps: [BARREL],
          source: `export { C9 } from 'ui-kit'`,
        },
      ],
    })

    expect(check(graph)).toEqual([])
  })

  it('gives the fix for one name', () => {
    const graph = readApp({ layout: `import { C3 } from 'ui-kit'` })

    expect(check(graph)[0]?.fix).toBe(
      'Import the name from its own file, if the package has an entry for it, or turn on tree shaking in Expo.',
    )
  })

  it.each([
    `import * as Kit from 'ui-kit'`,
    `import Kit, { C3 } from 'ui-kit'`,
    `import { C3 } from 'ui-kit'\nconst kit = require('ui-kit')`,
    `export * from 'ui-kit'`,
    `import { C3, C99 } from 'ui-kit'`,
  ])('finds nothing when an import can take any name: %s', (layout) => {
    expect(check(readApp({ layout }))).toEqual([])
  })

  it('finds nothing when a module imports the barrel in a way that its source does not show', () => {
    const graph = readApp({
      layout: `import { C3 } from 'ui-kit'`,
      more: [
        {
          id: 20,
          path: '/app/screen.tsx',
          deps: [BARREL],
          source: `import { View } from 'react-native'`,
        },
      ],
    })

    expect(check(graph)).toEqual([])
  })

  it('finds nothing when the app imports more than half of the names', () => {
    const names = Array.from({ length: 16 }, (_, i) => i)
    const graph = readApp({
      layout: `import { ${names.map((i) => `C${i}`).join(', ')} } from 'ui-kit'`,
      padding: 3000,
    })
    const saving = removal(graph, [BARREL], names.map(idOf)).gzip

    // Only the half limit stops the finding: the saving is over 10 KB.
    expect(saving).toBeGreaterThan(10 * 1024)
    expect(check(graph)).toEqual([])
  })

  it.each([
    [10, 1],
    [9, 0],
  ])('needs 10 or more re-exports: %i gives %i findings', (count, findings) => {
    const layout = `import { C3 } from 'ui-kit'`

    expect(check(readApp({ layout, count, padding: 3000 }))).toHaveLength(
      findings,
    )
  })

  it('finds nothing when the saving is under 10 KB', () => {
    const graph = readApp({
      layout: `import { C3 } from 'ui-kit'`,
      padding: 60,
    })

    expect(check(graph)).toEqual([])
  })

  it('finds nothing for a barrel at a subpath of the package', () => {
    const graph = readApp({
      layout: `import { C3 } from 'ui-kit/icons'`,
      entry: '/node_modules/ui-kit/dist/icons/index.js',
    })

    expect(check(graph)).toEqual([])
  })
})
