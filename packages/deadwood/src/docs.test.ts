import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { run } from './cli'
import { readExport } from './export/read'
import type { Report } from './report/report'
import { rules } from './rules/index'
import { createContext } from './rules/rule'
import { png } from './testing/images'
import { type ModuleSpec, noise, writeExport } from './testing/write-export'

const DOCS = join(import.meta.dirname, '../../../docs')
const LISTS = {
  'README.md': join(import.meta.dirname, '../../../README.md'),
  'packages/deadwood/README.md': join(import.meta.dirname, '../README.md'),
  'packages/deadwood/llms.txt': join(import.meta.dirname, '../llms.txt'),
}
const HOME = join(import.meta.dirname, '../../../site/src/pages/index.tsx')
const PAGES = readdirSync(DOCS, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.md'))
  .map((file) => join(DOCS, file))

/** The first cell of each table row below a heading, with no backticks. */
function firstCells(page: string, heading: string): string[] {
  const lines = readFileSync(join(DOCS, page), 'utf8').split(/\r?\n/)
  const start = lines.findIndex(
    (line) => line === `## ${heading}` || line === `### ${heading}`,
  )
  if (start === -1) throw new Error(`${page} has no heading "${heading}"`)
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^##+ /.test(line))
  return rest
    .slice(0, end === -1 ? undefined : end)
    .flatMap((line) => /^\| `([^`]+)` \|/.exec(line)?.[1] ?? [])
}

// Another package on npm has the name `deadwood`, and it can remove code.
it('gives no command that runs the other `deadwood` of npm', () => {
  expect(PAGES.length).toBeGreaterThan(0)
  for (const file of [...PAGES, ...Object.values(LISTS), HOME]) {
    expect(readFileSync(file, 'utf8'), file).not.toMatch(/npx deadwood\b/)
  }
})

it('links to the pages of the site, and each one exists', () => {
  // The build of the site makes these, and "Write a rule" has a sample rule.
  const others = ['', 'llms.txt', 'llms-full.txt', 'rules/demo-data/']
  let count = 0
  for (const file of [...PAGES, ...Object.values(LISTS)]) {
    const text = readFileSync(file, 'utf8')
    expect(text, file).not.toContain('/deadwood/blob/main/docs/')
    const links = text.matchAll(
      /https:\/\/rootnative\.org\/deadwood\/([^\s)"'`]*)/g,
    )
    for (const [link, path = ''] of links) {
      const page = path.replace(/[.,:]+$/, '')
      if (others.includes(page)) continue
      count++
      const found = existsSync(join(DOCS, page.replace(/\/$/, '.md')))
      expect(found, `${link} in ${file}`).toBe(true)
    }
  }
  expect(count).toBeGreaterThan(0)
})

it.each(Object.entries(LISTS))('lists each rule in %s', (_, file) => {
  const text = readFileSync(file, 'utf8')
  const listed = [...text.matchAll(/^[|-] \[`([a-z-]+)`\]\(/gm)]
  expect(listed.map(([, id]) => id).sort()).toEqual(
    rules.map((rule) => rule.id).sort(),
  )
  for (const rule of rules) expect(text).toContain(rule.title)
})

it('lists each rule on the home page of the site', () => {
  const text = readFileSync(HOME, 'utf8')
  const listed = [...text.matchAll(/id: '([^']+)',\s+title: '([^']+)'/g)]
  expect(listed.map(([, id, title]) => `${id}: ${title}`).sort()).toEqual(
    rules.map((rule) => `${rule.id}: ${rule.title}`).sort(),
  )
})

const help = run(['help']).stdout

it('has each option of the help in llms.txt', () => {
  const text = readFileSync(LISTS['packages/deadwood/llms.txt'], 'utf8')
  const options = [...help.matchAll(/^ {2}(--\S+(?: <\w+>)?)/gm)]
  const listed = [...text.matchAll(/^- `(--[^`]+)`:/gm)]
  expect(options.length).toBeGreaterThan(0)
  expect(listed.map(([, option]) => option).sort()).toEqual(
    options.map(([, option]) => option).sort(),
  )
})

describe('docs/options.md', () => {
  it('has each option of the help, and no other', () => {
    const options = [...help.matchAll(/^ {2}(--\S+(?: <\w+>)?)/gm)]
    expect(options.length).toBeGreaterThan(0)
    expect(firstCells('options.md', 'Options of check')).toEqual(
      options.map(([, option]) => option),
    )
  })

  it('has each command of the help, and no other', () => {
    const commands = [...help.matchAll(/^ {2}(deadwood \w+(?: \[\w+\])?)/gm)]
    expect(commands.length).toBeGreaterThan(0)
    expect(firstCells('options.md', 'Commands')).toEqual(
      commands.map(([, command]) => command),
    )
  })
})

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-docs-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

describe('the exit codes', () => {
  it('are the same in the CLI, the tables and llms.txt', () => {
    writeExport(dist, {
      bundles: [
        { name: 'entry', modules: [{ id: 1, path: '/index.js' }], roots: [1] },
      ],
    })
    const codes = [
      ['check', dist],
      ['check', dist, '--budget', '1b'],
      ['check', dist, '--no-such-option'],
    ].map((args) => run(args).code)
    const codesIn = (file: string, pattern: RegExp) =>
      [...readFileSync(file, 'utf8').matchAll(pattern)].map((m) => Number(m[1]))

    expect(codes).toEqual([0, 1, 2])
    for (const file of [
      join(DOCS, 'options.md'),
      LISTS['packages/deadwood/README.md'],
    ]) {
      expect(codesIn(file, /^\| (\d) \|/gm), file).toEqual(codes)
    }
    const llms = codesIn(
      LISTS['packages/deadwood/llms.txt'],
      /(?<=^Exit codes:.*)\b(\d) (?:for|when)\b/gm,
    )
    expect(llms).toEqual(codes)
  })
})

describe('docs/json-output.md', () => {
  it('has each field of the JSON, and no other', () => {
    const logo = { bytes: 4000, seed: 1 }
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/index.js', deps: [2, 3] },
            {
              id: 2,
              path: '/a/logo.png',
              asset: { path: '/assets/a/logo.png', ...logo },
            },
            {
              id: 3,
              path: '/b/logo.png',
              asset: { path: '/assets/b/logo.png', ...logo },
            },
          ],
          roots: [1],
        },
      ],
      pages: { 'index.html': ['entry'] },
    })
    const { stdout } = run(['check', dist, '--json', '--budget', '1kb'])
    const report = JSON.parse(stdout)

    const objects = {
      'The report': report,
      'A size': report.total,
      'A page': report.pages[0],
      'A finding': report.findings[0],
      'An item': report.items[0],
      'The budget': report.budget,
    }
    for (const [heading, object] of Object.entries(objects)) {
      expect(
        firstCells('json-output.md', heading).sort(),
        `the fields below "${heading}"`,
      ).toEqual(Object.keys(object).sort())
    }
  })
})

describe('docs/rules', () => {
  const range = (count: number, from: number) =>
    Array.from({ length: count }, (_, i) => from + i)
  const jsonModule = (id: number, path: string, value: object): ModuleSpec => {
    const text = JSON.stringify(value)
    return { id, path, body: `m.exports=${text}`, source: text }
  }

  /** One app with a finding of each rule. */
  function writeAppWithEachFinding(platform = 'web') {
    const kit = range(30, 100)
    const locales = ['ar', 'de', 'es', 'fr', 'ja', 'ko']
    const logo = { bytes: 4000, seed: 1 }
    const modules: ModuleSpec[] = [
      {
        id: 10,
        path: '/a/logo.png',
        asset: { path: '/assets/a/logo.png', ...logo },
      },
      {
        id: 11,
        path: '/b/logo.png',
        asset: { path: '/assets/b/logo.png', ...logo },
      },
      {
        id: 12,
        path: '/photo.png',
        asset: {
          path: '/assets/photo.png',
          bytes: 200_000,
          header: png(4000, 3000),
        },
      },
      jsonModule(13, '/countries.json', { text: noise(60_000, 13) }),
      { id: 20, path: '/node_modules/icons/index.js', deps: [21, 22] },
      jsonModule(
        21,
        '/node_modules/icons/glyphs.json',
        Object.fromEntries([
          ['home', 0xf0000],
          ...range(200, 1).map((i) => [`glyph-${i}`, 0xf0000 + i]),
        ]),
      ),
      {
        id: 22,
        path: '/node_modules/icons/Icons.ttf',
        asset: { path: '/assets/node_modules/icons/Icons.ttf', bytes: 60_000 },
      },
      { id: 30, path: '/node_modules/twin/index.js', padding: 4000 },
      { id: 31, path: '/node_modules/lib/index.js', deps: [32] },
      {
        id: 32,
        path: '/node_modules/lib/node_modules/twin/index.js',
        padding: 3000,
      },
      {
        id: 40,
        path: '/node_modules/ui-kit/index.js',
        deps: kit,
        source: kit
          .map((id) => `export { C${id} } from './c${id}.js';`)
          .join('\n'),
      },
      ...kit.map((id) => ({
        id,
        path: `/node_modules/ui-kit/c${id}.js`,
        padding: 800,
      })),
      {
        id: 50,
        path: '/node_modules/dates/locale/index.js',
        deps: locales.map((_, i) => 200 + i),
      },
      ...locales.map((code, i) => ({
        id: 200 + i,
        path: `/node_modules/dates/locale/${code}.js`,
        padding: 4000,
      })),
      { id: 60, path: '/node_modules/promise/index.js', padding: 4000 },
      {
        id: 70,
        path: '/node_modules/react-dom/server.browser.js',
        padding: 4000,
      },
      { id: 80, path: '/Button.stories.tsx', padding: 4000 },
      { id: 81, path: '/node_modules/kit/Card.test.tsx', padding: 4000 },
    ]
    writeExport(dist, {
      platform,
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/index.tsx',
              deps: [10, 11, 12, 13, 20, 30, 31, 40, 50, 60, 70, 80, 81],
              source: `import { C100 } from 'ui-kit'\n<Icon name="home" />\nsetLocale('de')`,
            },
            ...modules,
          ],
          roots: [1],
        },
      ],
    })
  }

  it('has each field of `data` on the page of its rule, and no other', () => {
    writeAppWithEachFinding()
    const report = JSON.parse(run(['check', dist, '--json']).stdout) as Report
    const pages = readdirSync(join(DOCS, 'rules')).filter((page) =>
      readFileSync(join(DOCS, 'rules', page), 'utf8').includes(
        '\n## JSON output',
      ),
    )

    // A new rule with fields in `data` needs a finding in the app above.
    expect(report.findings.map((f) => `${f.rule}.md`).sort()).toEqual(
      pages.sort(),
    )
    for (const { rule, data } of report.findings) {
      const page = `rules/${rule}.md`
      expect(firstCells(page, 'JSON output').sort(), page).toEqual(
        Object.keys(data).sort(),
      )
      const copies = (data.copies ?? []) as object[]
      const text = readFileSync(join(DOCS, page), 'utf8')
      for (const field of Object.keys(copies[0] ?? {})) {
        expect(text, `${page}: a field of copies`).toContain(`\`${field}\``)
      }
    }
  })

  it.each(['web', 'ios', 'android'])(
    'lists only app files in test-code data for the %s export',
    (platform) => {
      writeAppWithEachFinding(platform)
      const report = JSON.parse(run(['check', dist, '--json']).stdout) as Report
      const finding = report.findings.find((f) => f.rule === 'test-code')

      expect(finding?.data.files).toEqual(['Button.stories.tsx'])
    },
  )

  it('gives no path with a `/` in front in the JSON', () => {
    writeAppWithEachFinding()

    expect(run(['check', dist, '--json']).stdout).not.toMatch(/"\/./)
  })
})

describe('docs/write-a-rule.md', () => {
  it('has the parts of the context, and the fields of a module and an asset', () => {
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            {
              id: 1,
              path: '/logo.png',
              asset: { path: '/assets/logo.png', bytes: 100 },
            },
          ],
          roots: [1],
        },
      ],
    })
    const context = createContext(readExport(dist))
    const cells = (heading: string) => firstCells('write-a-rule.md', heading)
    const parts = cells('The context').map((part) => part.replace(/\(.*/, ''))
    const [module] = context.graph.modules.values()
    const [asset] = context.graph.assets.values()

    expect(parts.sort()).toEqual(Object.keys(context).sort())
    expect(cells('An asset').sort()).toEqual(Object.keys(asset ?? {}).sort())
    // The page has only the fields of a module that a rule needs.
    expect(cells('A module').length).toBeGreaterThan(0)
    expect(Object.keys(module ?? {})).toEqual(
      expect.arrayContaining(cells('A module')),
    )
  })
})
