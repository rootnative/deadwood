import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { removal } from '../export/graph'
import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { writeExport } from '../testing/write-export'
import { createContext, type Rule, type RuleFinding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-rule-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const FONT = '/assets/node_modules/icons/Icons.ttf'

/**
 * The app and a library both import the icon package. Module 9 is in no
 * chain, and it comes first in the bundle, before the lower ids.
 */
function readApp(): ExportGraph {
  writeExport(dist, {
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 9, path: '/node_modules/icons/unused.js', deps: [6] },
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3] },
          { id: 3, path: '/app/_layout.tsx', deps: [4, 5, 6] },
          { id: 4, path: '/node_modules/react/index.js' },
          { id: 5, path: '/node_modules/ui-kit/index.js', deps: [6, 4] },
          { id: 6, path: '/node_modules/icons/index.js', deps: [7, 8] },
          { id: 7, path: '/node_modules/icons/glyphs.json' },
          {
            id: 8,
            path: '/node_modules/icons/Icons.ttf',
            asset: { path: FONT, bytes: 500 },
          },
        ],
        roots: [1],
      },
    ],
  })
  return readExport(dist)
}

const size = (gzip: number) => ({ bytes: gzip * 2, gzip })

function finding(subject: string, saving: number): RuleFinding {
  return {
    subject,
    size: size(100),
    message: `${subject} is wrong`,
    chain: ['app/_layout.tsx', subject],
    fix: `Drop ${subject}.`,
    saving: size(saving),
  }
}

function rule(id: string, found: RuleFinding[]): Rule {
  return {
    id,
    title: `Finds ${id}`,
    docs: `https://example.com/${id}`,
    check: () => found,
  }
}

describe('runRules', () => {
  it('adds the rule id and the link of the rule to each finding', () => {
    const findings = runRules(readApp(), [
      rule('one', [{ ...finding('react', 50), data: { count: 2 } }]),
    ])

    expect(findings).toEqual([
      {
        rule: 'one',
        subject: 'react',
        size: { bytes: 200, gzip: 100 },
        saving: { bytes: 100, gzip: 50 },
        message: 'react is wrong',
        chain: ['app/_layout.tsx', 'react'],
        fix: 'Drop react.',
        docs: 'https://example.com/one',
        data: { count: 2 },
      },
    ])
  })

  it('gives empty data when the rule gives none', () => {
    const [found] = runRules(readApp(), [rule('one', [finding('react', 50)])])

    expect(found?.data).toEqual({})
  })

  it('gives the largest saving first, then the order of rule and subject', () => {
    const findings = runRules(readApp(), [
      rule('b-rule', [finding('zeta', 10), finding('alpha', 10)]),
      rule('a-rule', [finding('omega', 10), finding('small', 5)]),
      rule('c-rule', [finding('large', 90)]),
    ])

    expect(findings.map((f) => `${f.rule} ${f.subject}`)).toEqual([
      'c-rule large',
      'a-rule omega',
      'b-rule alpha',
      'b-rule zeta',
      'a-rule small',
    ])
  })

  it('gives no findings for no rules', () => {
    expect(runRules(readApp(), [])).toEqual([])
  })

  it('gives the id of a rule that fails', () => {
    const cause = new Error('no glyph map')
    const broken: Rule = {
      ...rule('broken', []),
      check: () => {
        throw cause
      },
    }

    const graph = readApp()
    let thrown: unknown
    try {
      runRules(graph, [broken])
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(Error)
    expect(thrown).toMatchObject({
      message: 'The rule broken failed: no glyph map',
      cause,
    })
  })

  it('gives each rule the same context', () => {
    const seen: unknown[] = []
    const spy = (id: string): Rule => ({
      ...rule(id, []),
      check: (context) => {
        seen.push(context)
        return []
      },
    })
    runRules(readApp(), [spy('one'), spy('two')])

    expect(seen).toHaveLength(2)
    expect(seen[0]).toBe(seen[1])
  })
})

describe('createContext', () => {
  it('gives the modules that import a module, by id', () => {
    const context = createContext(readApp())
    const ids = (id: number) => context.dependents(id).map((m) => m.id)

    expect(ids(6)).toEqual([3, 5, 9])
    expect(ids(4)).toEqual([3, 5])
    expect(ids(1)).toEqual([])
  })

  it('gives the modules of a package, and of the app for null', () => {
    const context = createContext(readApp())
    const ids = (pkg: string | null) => context.modulesOf(pkg).map((m) => m.id)

    expect(ids('icons')).toEqual([6, 7, 8, 9])
    expect(ids(null)).toEqual([2, 3])
    expect(ids('lodash')).toEqual([])
  })

  it('gives what goes away with a cut, as the graph function does', () => {
    const graph = readApp()

    expect(createContext(graph).removal([6])).toEqual(removal(graph, [6]))
    expect(createContext(graph).removal([6], [7])).toEqual(
      removal(graph, [6], [7]),
    )
    expect(removal(graph, [6], [7]).modules).not.toEqual(
      removal(graph, [6]).modules,
    )
  })

  it('gives the import chain from the first file of the app', () => {
    const context = createContext(readApp())

    expect(context.chain([7])).toEqual(['app/_layout.tsx', 'icons'])
    expect(context.chain([5, 6])).toEqual(['app/_layout.tsx', 'ui-kit'])
    expect(context.chain([9])).toEqual([])
  })
})

describe('runRules with two findings of one subject', () => {
  const shown = (graph: ExportGraph, rules: Rule[]) =>
    runRules(graph, rules).map((f) => `${f.rule} ${f.subject}`)

  it('shows only the larger of two findings with the same subject', () => {
    const graph = readApp()

    expect(
      shown(graph, [
        rule('a', [finding('react', 10)]),
        rule('b', [finding('react', 20)]),
      ]),
    ).toEqual(['b react'])
  })

  it('drops a finding whose asset or module the larger fix removes', () => {
    const graph = readApp()
    const removes = removal(graph, [6])

    expect(
      shown(graph, [
        rule('big', [{ ...finding('icon-set', 90), removes }]),
        rule('asset', [finding(FONT, 50)]),
        rule('module', [finding('/node_modules/icons/glyphs.json', 30)]),
        rule('other', [finding('react', 10)]),
      ]),
    ).toEqual(['big icon-set', 'other react'])
  })

  it('drops a finding of a package that the larger fix removes in full', () => {
    const graph = readApp()
    const removes = removal(graph, [5])

    expect(
      shown(graph, [
        rule('big', [
          { ...finding('/node_modules/ui-kit/index.js', 90), removes },
        ]),
        rule('package', [finding('ui-kit', 40)]),
      ]),
    ).toEqual(['big /node_modules/ui-kit/index.js'])
  })

  it('keeps a finding of a package that the larger fix removes in part', () => {
    const graph = readApp()
    // Only the glyph map of the icons goes.
    const removes = removal(graph, [7])

    expect(
      shown(graph, [
        rule('big', [
          { ...finding('/node_modules/icons/glyphs.json', 90), removes },
        ]),
        rule('package', [finding('icons', 40)]),
      ]),
    ).toEqual(['big /node_modules/icons/glyphs.json', 'package icons'])
  })

  it('shows both when the finding that removes has the smaller saving', () => {
    const graph = readApp()
    const removes = removal(graph, [6])

    expect(
      shown(graph, [
        rule('small', [{ ...finding('icon-set', 20), removes }]),
        rule('asset', [finding(FONT, 50)]),
      ]),
    ).toEqual([`asset ${FONT}`, 'small icon-set'])
  })

  it('gives no `removes` in a finding', () => {
    const graph = readApp()
    const removes = removal(graph, [6])
    const [found] = runRules(graph, [
      rule('a', [{ ...finding('react', 10), removes }]),
    ])

    expect(found).not.toHaveProperty('removes')
  })
})
