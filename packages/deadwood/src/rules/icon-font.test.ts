import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import {
  type ExportSpec,
  type ModuleSpec,
  writeExport,
} from '../testing/write-export'
import { iconFont } from './icon-font'
import { type Finding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-icon-font-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const FONT = '/assets/node_modules/@scope/icons/fonts/Icons.6e43.ttf'
const SET = 5

/** A JSON glyph map: the names, then `glyph-0` and up to `filler` more. */
function glyphMap(
  id: number,
  path: string,
  names: string[],
  filler = 200,
): ModuleSpec {
  const all = [
    ...names,
    ...Array.from({ length: filler }, (_, i) => `glyph-${i}`),
  ]
  const json = JSON.stringify(
    Object.fromEntries(all.map((name, i) => [name, 0xf0000 + i])),
  )
  return { id, path, body: `m.exports=${json}`, source: json }
}

interface AppOptions {
  /** The source of `app/_layout.tsx`. */
  layout: string
  /** More modules in the bundle. The layout imports the ids of `imports`. */
  modules?: ModuleSpec[]
  imports?: number[]
  glyphs?: string[]
  filler?: number
  fontBytes?: number
  platform?: string
}

/**
 * An app whose layout imports an icon set of one package, as in the scoped
 * packages of an icon library: the set (5) imports a shared module (6),
 * the glyph map (7) and the font (8).
 */
function readApp(options: AppOptions): ExportGraph {
  const spec: ExportSpec = {
    platform: options.platform,
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3] },
          {
            id: 3,
            path: '/app/_layout.tsx',
            deps: [4, SET, ...(options.imports ?? [])],
            source: options.layout,
          },
          { id: 4, path: '/node_modules/react/index.js', padding: 2000 },
          {
            id: SET,
            path: '/node_modules/@scope/icons/lib/index.js',
            deps: [6, 7, 8],
          },
          {
            id: 6,
            path: '/node_modules/@scope/icons-common/index.js',
            padding: 3000,
          },
          glyphMap(
            7,
            '/node_modules/@scope/icons/glyphmaps/Icons.json',
            options.glyphs ?? ['home', 'close', 'plus', 'account', 'search'],
            options.filler,
          ),
          {
            id: 8,
            path: '/node_modules/@scope/icons/fonts/Icons.ttf',
            asset: { path: FONT, bytes: options.fontBytes ?? 60_000 },
          },
          ...(options.modules ?? []),
        ],
        roots: [1],
      },
    ],
  }
  writeExport(dist, spec)
  return readExport(dist, options.platform)
}

const check = (graph: ExportGraph): Finding[] => runRules(graph, [iconFont])

describe('icon-font', () => {
  it('finds an icon font where the app draws a few of the glyphs', () => {
    const graph = readApp({
      layout: `export default () => <><Icon name="home" /><Chip icon="close" /></>`,
    })
    const gone = removal(graph, [SET])
    const font = graph.assets.get(FONT)

    expect(check(graph)).toEqual([
      {
        rule: 'icon-font',
        subject: FONT,
        size: { bytes: 60_000, gzip: font?.gzip },
        saving: { bytes: gone.bytes - 2 * 364, gzip: gone.gzip - 2 * 182 },
        message: 'the app draws 2 of 205 glyphs',
        chain: ['app/_layout.tsx', '@scope/icons'],
        fix: 'Draw the 2 icons as SVG paths.',
        docs: 'https://rootnative.org/deadwood/rules/icon-font/',
        data: {
          glyphCount: 205,
          usedGlyphs: ['close', 'home'],
          glyphsByPackage: {},
          fonts: [FONT],
        },
      },
    ])
    // The saving has the font, and the code that only the set uses.
    expect(gone.assets.map((a) => a.path)).toEqual([FONT])
    expect(gone.modules.map((m) => m.id)).toEqual([SET, 6, 7, 8])
  })

  it('counts a glyph name only in an icon position', () => {
    const graph = readApp({
      layout: [
        `const label = 'account'`,
        `export default () => <Field title="plus" placeholder="search">`,
        `  <Icon name="home" label="close" />`,
        `</Field>`,
      ].join('\n'),
    })

    expect(check(graph)[0]?.data.usedGlyphs).toEqual(['home'])
  })

  it('counts each icon position of a line', () => {
    const graph = readApp({
      layout: `const tabs = [{ icon: 'home' }, { icon: 'close' }], more = <><Icon name="plus" /><Icon name="search" /></>`,
    })

    expect(check(graph)[0]?.data.usedGlyphs).toEqual([
      'close',
      'home',
      'plus',
      'search',
    ])
  })

  it('counts the names in a table of icons', () => {
    const graph = readApp({
      glyphs: ['home', 'home-outline', 'close', 'plus', 'account', 'search'],
      layout: [
        `const CATEGORY_ICONS: Record<string, string> = {`,
        `  // The reader's own page`,
        `  'account': 'home',`,
        `  top: active ? 'home-outline' : 'close', /* 'search' */`,
        `}`,
        `const label = 'search'`,
        `export default ({ id }) => <Icon name={CATEGORY_ICONS[id]} />`,
      ].join('\n'),
    })

    expect(check(graph)[0]?.data.usedGlyphs).toEqual([
      'close',
      'home',
      'home-outline',
    ])
  })

  it.each([
    `const ICONS = ['home', 'close']`,
    `const tabIcons = { feed: { on: 'home', off: 'close' } } as const`,
    `const iconByType = Object.freeze({ a: 'home', b: 'close' })`,
    `const ICON_NAMES = new Map(), iconMap = 0\nlet iconMap2\nvar STAT_ICON = {\n a: 'home',\n b: 'close' }`,
    `const name = ICONS[id] ?? (open ? 'home' : 'close')`,
    `const tab = { icon: open\n  ? 'home'\n  : 'close', title: 'search' }`,
    `const icon = 'home'\nconst label = 'search', closeIcon = 'close'`,
    `<Chip icon={mode === 'search' ? 'home' : 'close'} />`,
    `<Tab icon={() => <Label text="search" />} selectedIcon={open ? 'home' : 'close'} />`,
  ])('counts the names of %s', (layout) => {
    expect(check(readApp({ layout }))[0]?.data.usedGlyphs).toEqual([
      'close',
      'home',
    ])
  })

  it.each([
    `const iconButtonStyles = {\n  a: 'close',\n}`,
    `const LABELS = {\n  a: 'close',\n}`,
    `const ICONS = { 'close': 'home', "plus": 'home' }`,
    `const ICONS = {\n  a: 'close',`,
    `<Chip iconStyle="close" iconColor="plus" icon-size="search" />`,
  ])('does not count the names of %s', (table) => {
    const layout = `const first = { icon: 'home' }\n${table}`

    expect(check(readApp({ layout }))[0]?.data.usedGlyphs).toEqual(['home'])
  })

  it('counts a default name in a package that imports the icons', () => {
    const graph = readApp({
      layout: `export default () => <><Icon name="home" /><SearchField /></>`,
      imports: [10, 12],
      modules: [
        {
          id: 10,
          path: '/node_modules/ui-kit/search-field.js',
          deps: [SET],
          source: `const icon = props.clearIcon ?? 'close'`,
        },
        // It doesn't import the icons, so its names aren't drawn with them.
        {
          id: 12,
          path: '/node_modules/other-kit/index.js',
          source: `export const menu = { icon: 'plus' }`,
        },
      ],
    })
    const [found] = check(graph)

    expect(found?.message).toBe('the app draws 2 of 205 glyphs')
    expect(found?.data).toMatchObject({
      usedGlyphs: ['close', 'home'],
      glyphsByPackage: { 'ui-kit': ['close'] },
    })
  })

  it('counts the name of a component whose name ends in Icon or Icons', () => {
    const graph = readApp({
      layout: [
        `<Ionicons name={focused ? 'home' : 'close'} size={24} />`,
        `<TabBarIcon name="plus" />`,
        `<IconButton name="account" />`,
      ].join('\n'),
    })

    expect(check(graph)[0]?.data.usedGlyphs).toEqual(['close', 'home', 'plus'])
  })

  it('counts the name of a component that comes from the icon package', () => {
    const graph = readApp({
      layout: [
        `import Glyph, { Icons as Sign } from '@scope/icons/static'`,
        `import { Avatar } from 'other-kit'`,
        `<Glyph onPress={() => open('plus')} name="home" />`,
        `<Row left={() => <Sign {...props} name={`,
        `  open ? 'close' : 'account'`,
        `} />} />`,
        `<Avatar name="search" />`,
      ].join('\n'),
    })

    expect(check(graph)[0]?.data.usedGlyphs).toEqual([
      'account',
      'close',
      'home',
    ])
  })

  it('gives one finding for a set with a font for each style', () => {
    const file = (id: number, name: string, bytes: number): ModuleSpec => ({
      id,
      path: `/node_modules/@scope/awesome/fonts/${name}.ttf`,
      asset: { path: `/assets/${name}.aa.ttf`, bytes },
    })
    const map = (id: number, name: string, glyph: string) =>
      glyphMap(id, `/node_modules/@scope/awesome/maps/${name}.json`, [glyph])
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/_layout.tsx',
              deps: [3, 4],
              source: [
                `import Static from '@scope/awesome/static'`,
                `<Static name="github" iconStyle="brand" />`,
              ].join('\n'),
            },
            {
              id: 4,
              path: '/app/screen.tsx',
              deps: [2],
              source: [
                `import Awesome from '@scope/awesome'`,
                `<Awesome name="gear" iconStyle="solid" />`,
              ].join('\n'),
            },
            {
              id: 2,
              path: '/node_modules/@scope/awesome/index.js',
              deps: [10, 11, 20, 21],
            },
            // The fonts of this entry are in the native code of the app.
            {
              id: 3,
              path: '/node_modules/@scope/awesome/static.js',
              deps: [11, 10],
            },
            map(10, 'brand', 'github'),
            map(11, 'solid', 'gear'),
            file(20, 'Brand', 30_000),
            file(21, 'Solid', 50_000),
          ],
          roots: [1],
        },
      ],
    })
    const graph = readExport(dist)
    const findings = check(graph)

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      subject: '/assets/Solid.aa.ttf',
      size: { bytes: 80_000 },
      // The maps have 200 names in common.
      message: 'the app draws 2 of 202 glyphs in 2 fonts',
      // The import that brings the fonts, not the shorter one to the static entry.
      chain: ['app/_layout.tsx', 'app/screen.tsx', '@scope/awesome'],
      data: {
        usedGlyphs: ['gear', 'github'],
        fonts: ['/assets/Solid.aa.ttf', '/assets/Brand.aa.ttf'],
      },
    })
    // The static entry goes too, or the glyph maps stay.
    const gone = removal(graph, [2, 3])
    expect(findings[0]?.saving.gzip).toBe(gone.gzip - 2 * 182)
    expect(gone.modules).toHaveLength(6)
  })

  it('counts only its own font for each set of a package with two sets', () => {
    const ION = '/assets/node_modules/@expo/vector-icons/Ionicons.11aa.ttf'
    const MATERIAL = '/assets/node_modules/@expo/vector-icons/Material.22bb.ttf'
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
            {
              id: 2,
              path: '/app/_layout.tsx',
              deps: [3, 4],
              // A file of the app can export `MaterialIcons` again.
              source: [
                `import { Ionicons as Ion } from '@expo/vector-icons'`,
                `import { MaterialIcons } from './icons'`,
                `<Ion name="home" /><MaterialIcons name="search" />`,
              ].join('\n'),
            },
            ...[
              { id: 3, name: 'Ionicons', font: ION, bytes: 40_000 },
              { id: 4, name: 'MaterialIcons', font: MATERIAL, bytes: 80_000 },
            ].flatMap((set): ModuleSpec[] => [
              {
                id: set.id,
                path: `/node_modules/@expo/vector-icons/build/${set.name}.js`,
                deps: [9, set.id * 10, set.id * 10 + 1],
              },
              glyphMap(
                set.id * 10,
                `/node_modules/@expo/vector-icons/build/glyphmaps/${set.name}.json`,
                ['home', 'search'],
              ),
              {
                id: set.id * 10 + 1,
                path: `/node_modules/@expo/vector-icons/build/fonts/${set.name}.ttf`,
                asset: { path: set.font, bytes: set.bytes },
              },
            ]),
            {
              id: 9,
              path: '/node_modules/@expo/vector-icons/build/createIconSet.js',
              padding: 2000,
            },
          ],
          roots: [1],
        },
      ],
    })
    const graph = readExport(dist)
    const findings = check(graph)
    const of = (font: string) => findings.find((f) => f.subject === font)

    expect(findings.map((f) => f.subject)).toEqual([MATERIAL, ION])
    expect(of(ION)?.fix).toBe('Draw the icon as an SVG path.')
    expect(of(ION)?.data.usedGlyphs).toEqual(['home'])
    expect(of(MATERIAL)?.data.usedGlyphs).toEqual(['search'])
    // The shared module stays for the other set.
    expect(of(ION)?.saving.gzip).toBe(removal(graph, [3]).gzip - 182)
    expect(removal(graph, [3]).assets.map((a) => a.path)).toEqual([ION])
  })

  it('finds nothing for a font with no glyph map', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/_layout.tsx',
              deps: [2, 3],
              source: `useFonts({ Serif: require('./Serif.ttf') })\nconst tab = { icon: 'home' }`,
            },
            {
              id: 2,
              path: '/assets/fonts/Serif.ttf',
              asset: { path: '/assets/assets/fonts/Serif.ttf', bytes: 60_000 },
            },
            glyphMap(3, '/app/strings.json', ['home'], 20),
          ],
          roots: [1],
        },
      ],
    })

    expect(check(readExport(dist))).toEqual([])
  })

  it('finds nothing when the saving is under 10 KB', () => {
    const glyphs = Array.from({ length: 150 }, (_, i) => `drawn-${i}`)
    const graph = readApp({
      layout: glyphs.map((name) => `{ icon: '${name}' },`).join('\n'),
      glyphs,
      filler: 50,
      fontBytes: 30_000,
    })
    const saving = removal(graph, [SET]).gzip - glyphs.length * 182

    expect(saving).toBeGreaterThan(0)
    expect(saving).toBeLessThan(10 * 1024)
    expect(check(graph)).toEqual([])
  })

  it.each([
    [`<Icon name="home" />`, 'Draw the icon as an SVG path'],
    [
      `<Icon name="home" />\n<Icon name="close" />`,
      'Draw the 2 icons as SVG paths',
    ],
  ])('names the SVG library that iOS and Android need', (layout, fix) => {
    const native = check(readApp({ layout, platform: 'ios' }))

    expect(native[0]?.fix).toBe(`${fix} with react-native-svg.`)
    expect(check(readApp({ layout }))[0]?.fix).toBe(`${fix}.`)
  })

  it('finds nothing when it finds no glyph name', () => {
    const graph = readApp({ layout: `<Icon name={props.name} />` })

    expect(check(graph)).toEqual([])
  })
})
