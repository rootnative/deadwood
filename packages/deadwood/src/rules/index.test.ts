import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readExport } from '../export/read'
import { noise, writeExport } from '../testing/write-export'
import { rules } from './index'
import { runRules } from './rule'

const RULES = fileURLToPath(new URL('.', import.meta.url))
const DOCS = fileURLToPath(new URL('../../../../docs/rules/', import.meta.url))

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-rules-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const ids = rules.map((rule) => rule.id)

describe('rules', () => {
  it('has each rule file of the folder, with its tests', () => {
    const files = readdirSync(RULES)
    const ruleFiles = files
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => file.replace(/\.ts$/, ''))
      .filter((file) => file !== 'index' && file !== 'rule')

    expect([...ids].sort()).toEqual(ruleFiles.sort())
    for (const id of ids) expect(files).toContain(`${id}.test.ts`)
  })

  it.each(ids)('gives %s a unique id in kebab case', (id) => {
    expect(id).toMatch(/^[a-z]+(?:-[a-z]+)*$/)
    expect(ids.filter((other) => other === id)).toHaveLength(1)
  })

  it.each(rules.map((rule) => [rule.id, rule]))(
    'gives %s a page with its title',
    (id, rule) => {
      const page = readFileSync(join(DOCS, `${id}.md`), 'utf8')

      expect(rule.docs).toBe(
        `https://github.com/rootnative/deadwood/blob/main/docs/rules/${id}.md`,
      )
      expect(page.split(/\r?\n/).slice(0, 3)).toEqual([
        `# ${id}`,
        '',
        `${rule.title}.`,
      ])
    },
  )

  it('finds nothing in an app with a text font and no dead code', () => {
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
              deps: [4, 5, 6],
              source: `useFonts({ Serif: require('../assets/Serif.ttf') })\nconst tab = { icon: 'home' }`,
            },
            { id: 4, path: '/node_modules/react/index.js', padding: 4000 },
            {
              id: 5,
              path: '/assets/Serif.ttf',
              asset: { path: '/assets/assets/Serif.ttf', bytes: 60_000 },
            },
            {
              id: 6,
              path: '/app/sizes.json',
              body: 'm.exports={"home":1,"tab":2}',
              source: '{"home":1,"tab":2}',
            },
          ],
          roots: [1],
        },
      ],
    })

    expect(runRules(readExport(dist), rules)).toEqual([])
  })

  it('gives one finding for an icon font, its glyph map and its font file', () => {
    const names = [
      'home',
      ...Array.from({ length: 3000 }, (_, i) => noise(12, i)),
    ]
    const json = JSON.stringify(
      Object.fromEntries(names.map((name, i) => [name, 0xf0000 + i])),
    )
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/app/_layout.tsx',
              deps: [2],
              source: '<Icon name="home" />',
            },
            { id: 2, path: '/node_modules/icons/index.js', deps: [3, 4] },
            {
              id: 3,
              path: '/node_modules/icons/glyphmaps/Icons.json',
              body: `m.exports=${json}`,
              source: json,
            },
            {
              id: 4,
              path: '/node_modules/icons/fonts/Icons.ttf',
              asset: { path: '/assets/Icons.ttf', bytes: 150_000 },
            },
          ],
          roots: [1],
        },
      ],
    })

    expect(
      runRules(readExport(dist), rules).map((f) => `${f.rule} ${f.subject}`),
    ).toEqual(['icon-font /assets/Icons.ttf'])
  })
})
