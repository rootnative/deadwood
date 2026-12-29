import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import pkg from '../package.json'
import { run } from './cli'
import { readExport } from './export/read'
import { formatJson } from './report/json'
import { buildReport, type Report } from './report/report'
import { rules } from './rules/index'
import { writeExport } from './testing/write-export'

describe('run', () => {
  it.each(['version', '--version', '-v'])(
    'prints the version for %s',
    (arg) => {
      expect(run([arg])).toEqual({
        code: 0,
        stdout: `${pkg.version}\n`,
        stderr: '',
      })
    },
  )

  it.each([[], ['help'], ['--help'], ['-h']])(
    'prints the help for %j',
    (...args) => {
      const result = run(args)
      expect(result.code).toBe(0)
      expect(result.stdout).toContain(`deadwood ${pkg.version}`)
      expect(result.stdout).toContain('deadwood version')
      expect(result.stdout).toContain('deadwood check [dist]')
      expect(result.stdout).toContain('--budget <size>')
      expect(result.stdout).toContain('--json')
      expect(result.stdout).toContain('--platform <name>')
      expect(result.stdout).toContain(
        'npx expo export --platform ios --source-maps --no-bytecode',
      )
    },
  )

  it('gives exit code 2 and a hint for an unknown command', () => {
    const result = run(['prune'])
    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('"prune" isn\'t a command')
    expect(result.stderr).toContain('deadwood help')
  })
})

describe('run check', () => {
  let dist: string
  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'deadwood-cli-'))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(dist, { recursive: true, force: true })
  })

  const FONT = '/assets/node_modules/@scope/icons/fonts/Icons.6e43.ttf'
  const writeApp = () =>
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
            { id: 2, path: '/app?ctx=1', asyncDeps: { 3: 'index' } },
          ],
          roots: [1],
        },
        {
          name: 'index',
          modules: [
            { id: 3, path: '/app/index.tsx', deps: [4, 6] },
            { id: 4, path: '/node_modules/@scope/icons/index.js', deps: [5] },
            {
              id: 5,
              path: '/node_modules/@scope/icons/fonts/Icons.ttf',
              asset: { path: FONT, bytes: 6000 },
            },
            { id: 6, path: '/node_modules/react/index.js', padding: 4000 },
          ],
        },
      ],
    })

  it('prints the weight of the export and its heaviest items', () => {
    writeApp()
    const result = run(['check', dist])

    expect(result).toMatchObject({ code: 0, stderr: '' })
    const lines = result.stdout.split('\n')
    expect(lines[0]).toBe('web export, sizes after gzip')
    expect(lines[2]).toMatch(
      /^Total {2}[\d.]+ KB {2}2 bundles \d\.\d KB, 1 asset 5\.9 KB$/,
    )
    expect(lines[5]).toMatch(
      /^ {2}[\d.]+ KB {2}index\.html {2}HTML 0\.\d KB, 2 scripts \d\.\d KB, 1 font 5\.9 KB$/,
    )
    expect(lines[7]).toBe(`No findings from ${rules.length} rules.`)
    expect(lines[9]).toBe('Heaviest: 5 of 5')
    expect(lines[10]).toMatch(
      /^ {2}5\.9 KB {2}\d\d\.\d% {2}asset {4}Icons\.6e43\.ttf$/,
    )
    expect(lines[11]?.trim()).toBe('app/index.tsx → @scope/icons')
    expect(lines[12]).toMatch(/package {2}react \(1 module\)$/)
    expect(lines[13]?.trim()).toBe('app/index.tsx → react')
  })

  /** The same app, with a glyph map: the font is an icon font now. */
  const writeIconApp = () => {
    const names = [
      'home',
      'close',
      ...Array.from({ length: 200 }, (_, i) => `g${i}`),
    ]
    const json = JSON.stringify(
      Object.fromEntries(names.map((name, i) => [name, 0xf0000 + i])),
    )
    writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [
            { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
            { id: 2, path: '/app?ctx=1', deps: [3] },
            {
              id: 3,
              path: '/app/index.tsx',
              deps: [4],
              source: `<Icon name="home" />\n<Icon name="close" />`,
            },
            {
              id: 4,
              path: '/node_modules/@scope/icons/index.js',
              deps: [5, 6],
            },
            {
              id: 5,
              path: '/node_modules/@scope/icons/glyphs.json',
              body: `m.exports=${json}`,
              source: json,
            },
            {
              id: 6,
              path: '/node_modules/@scope/icons/fonts/Icons.ttf',
              asset: { path: FONT, bytes: 60_000 },
            },
          ],
          roots: [1],
        },
      ],
    })
  }

  it('prints each finding, with exit code 0', () => {
    writeIconApp()
    const result = run(['check', dist])
    const lines = result.stdout.split('\n')
    const at = lines.indexOf('Findings: 1')

    expect(result).toMatchObject({ code: 0, stderr: '' })
    expect(at).toBeGreaterThan(0)
    expect(lines.slice(at + 1, at + 5)).toEqual([
      expect.stringMatching(
        /^ {2}icon-font {2}\d\d KB {2}Icons\.6e43\.ttf: the app draws 2 of 202 glyphs$/,
      ),
      expect.stringMatching(/^ +app\/index\.tsx → @scope\/icons$/),
      expect.stringMatching(
        /^ +Fix: Draw the 2 icons as SVG paths\. Saves about \d\d KB\.$/,
      ),
      expect.stringMatching(
        /^ +https:\/\/rootnative\.org\/deadwood\/rules\/icon-font\/$/,
      ),
    ])
  })

  const jsonReport = () =>
    JSON.parse(formatJson(buildReport(readExport(dist)))) as Report

  it('gives the findings in the JSON, and only the budget changes the exit code', () => {
    writeIconApp()
    const result = run(['check', dist, '--json', '--top', '1'])
    const report = JSON.parse(result.stdout) as Report

    expect(result.code).toBe(0)
    expect(report.rules).toEqual(rules.map((rule) => rule.id))
    expect(report.findings).toEqual(jsonReport().findings)
    expect(report.findings[0]).toMatchObject({
      rule: 'icon-font',
      subject: FONT.slice(1),
      data: { glyphCount: 202, usedGlyphs: ['close', 'home'] },
    })
    expect(run(['check', dist, '--budget', '1mb']).code).toBe(0)
    expect(run(['check', dist, '--budget', '5kb']).code).toBe(1)
  })

  it('prints the report as JSON for --json', () => {
    writeApp()
    const result = run(['check', dist, '--json'])
    const report = JSON.parse(result.stdout) as Report

    expect(result).toMatchObject({ code: 0, stderr: '' })
    expect(report).toEqual(jsonReport())
    expect(report.items).toHaveLength(5)
    expect(report.items[0]).toMatchObject({
      kind: 'asset',
      name: FONT.slice(1),
      bytes: 6000,
      chain: ['app/index.tsx', '@scope/icons'],
    })
    expect(report.pages[0]?.file).toBe('index.html')
    // The path of the folder changes from machine to machine.
    expect(result.stdout).not.toContain(JSON.stringify(dist).slice(1, -1))
  })

  it('prints the number of items of --top in the JSON too', () => {
    writeApp()
    const report = JSON.parse(
      run(['check', '--json', '--top', '2', dist]).stdout,
    ) as Report

    expect(report.items.map((i) => i.name)).toEqual([FONT.slice(1), 'react'])
  })

  it('prints no JSON for a usage error', () => {
    const result = run(['check', dist, '--json'])

    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(result.stderr).toMatch(/^deadwood: .* has no bundles/)
  })

  it('gives exit code 1 when the heaviest page is over the budget', () => {
    writeApp()
    const result = run(['check', dist, '--budget', '5kb'])

    expect(result).toMatchObject({ code: 1, stderr: '' })
    expect(result.stdout).toContain('Heaviest: 5 of 5\n')
    expect(result.stdout.split('\n').slice(-3)).toEqual([
      '',
      expect.stringMatching(
        /^Over the budget by \d\.\d KB: index\.html is \d\.\d KB, and the budget is 5\.0 KB\.$/,
      ),
      '',
    ])
  })

  it('gives exit code 0 when the heaviest page is in the budget', () => {
    writeApp()
    const result = run(['check', '--budget=1mb', dist])

    expect(result.code).toBe(0)
    expect(result.stdout).toMatch(
      /\nIn the budget: index\.html is \d\.\d KB, and the budget is 1,024 KB\.\n$/,
    )
  })

  it('gives the budget in the JSON, with the same exit code', () => {
    writeApp()
    const over = run(['check', dist, '--json', '--budget', '5kb'])
    const report = JSON.parse(over.stdout) as Report

    expect(over.code).toBe(1)
    expect(report.budget).toEqual({
      limit: 5120,
      page: 'index.html',
      gzip: report.pages[0]?.gzip,
      over: true,
    })
    expect(run(['check', dist, '--json', '--budget', '1mb']).code).toBe(0)
    expect(run(['check', dist, '--json']).stdout).not.toContain('"budget"')
  })

  it('prints no budget line when the command line has no budget', () => {
    writeApp()

    expect(run(['check', dist]).stdout).not.toMatch(/budget/i)
  })

  it('gives the same text for the same export', () => {
    writeApp()

    expect(run(['check', dist]).stdout).toBe(run(['check', dist]).stdout)
  })

  it.each([[['--top', '2']], [['--top=2']]])(
    'prints the number of items of %j',
    (option) => {
      writeApp()
      const before = run(['check', ...option, dist])
      const after = run(['check', dist, ...option])

      expect(before.stdout).toContain('Heaviest: 2 of 5\n')
      expect(before.stdout).not.toContain('@scope/icons (1 module)')
      expect(after).toEqual(before)
    },
  )

  it.each([
    [['--top'], '--top needs a number'],
    [['--top', '0'], '--top needs a number'],
    [['--top', 'ten'], '--top needs a number'],
    [['--top=1.5'], '--top needs a number'],
    [['--budget'], '--budget needs a size with a unit'],
    [['--budget', '900'], '--budget needs a size with a unit'],
    [['--budget=0kb'], '--budget needs a size with a unit'],
    [['--budget', '--json'], '--budget needs a size with a unit'],
    [['--platform'], '--platform needs web, ios or android'],
    [['--platform', 'windows'], '--platform needs web, ios or android'],
    [['--platform='], '--platform needs web, ios or android'],
    [['--tpo', '3'], '"--tpo" isn\'t an option of check'],
    [['-x'], '"-x" isn\'t an option of check'],
    [['--json=false'], '--json takes no value'],
    [['--json='], '--json takes no value'],
    [['dist', 'build'], 'it got two folders: dist and build'],
  ])('gives exit code 2 for %j', (args, message) => {
    const result = run(['check', ...args])

    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain(message)
  })

  it('gives exit code 2, not 1, when an unexpected error stops the check', () => {
    writeApp()
    const [rule] = rules
    if (!rule) throw new Error('no rule')
    vi.spyOn(rule, 'check').mockImplementation(() => {
      throw new TypeError('no such field')
    })
    const result = run(['check', dist, '--budget', '1kb', '--json'])

    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(result.stderr.split('\n').slice(0, 2)).toEqual([
      `deadwood: an unexpected error stopped the check: The rule ${rule.id} failed: no such field`,
      '  Tell us about it: https://github.com/rootnative/deadwood/issues',
    ])
    // The place in the code that failed, not only the place that caught it.
    expect(result.stderr).toMatch(/TypeError: no such field\n\s+at /)
  })

  it.each([
    [['--help']],
    [['-h']],
    [['dist', '--help']],
    [['--top', '--help']],
  ])('prints the help for check with %j', (args) => {
    expect(run(['check', ...args])).toEqual(run(['help']))
  })

  it('gives exit code 2 and the export command for a folder with no export', () => {
    const result = run(['check', dist])

    expect(result.code).toBe(2)
    expect(result.stdout).toBe('')
    expect(result.stderr).toMatch(/^deadwood: .* has no bundles/)
    expect(result.stderr).toContain('expo export --platform web --source-maps')
  })

  it('gives exit code 2, not an empty report, when it can read no module', () => {
    const { files } = writeExport(dist, {
      bundles: [
        {
          name: 'entry',
          modules: [{ id: 1, path: '/app/index.tsx' }],
          map: 'flat',
        },
      ],
    })
    writeFileSync(join(dist, `${files.entry}.map`), '{"version":3}')
    const result = run(['check', dist])

    expect(result).toMatchObject({ code: 2, stdout: '' })
    expect(result.stderr).toMatch(/^deadwood: can't read the modules of /)
    expect(result.stderr).toContain("the source map doesn't match the modules")
  })

  const writeFor = (platform: string) =>
    writeExport(dist, {
      platform,
      bundles: [
        {
          name: 'index',
          modules: [{ id: 1, path: `/app/${platform}.tsx` }],
          roots: [1],
        },
      ],
    })

  it.each(['web', 'ios', 'android'])(
    'reads the one platform of the folder: %s',
    (platform) => {
      writeFor(platform)
      const result = run(['check', dist])

      expect(result).toMatchObject({ code: 0, stderr: '' })
      expect(result.stdout).toMatch(new RegExp(`^${platform} export,`))
      expect(run(['check', dist, '--platform', platform])).toEqual(result)
    },
  )

  it('asks for --platform when the folder has two platforms', () => {
    writeFor('ios')
    writeFor('android')
    const result = run(['check', dist])

    expect(result).toMatchObject({ code: 2, stdout: '' })
    expect(result.stderr).toContain(
      'has more than one platform: ios, android. Choose one, such as "--platform ios".',
    )
  })

  it.each([[['--platform', 'android']], [['--platform=android']]])(
    'reads the platform of %j from a folder with two',
    (option) => {
      writeFor('ios')
      writeFor('android')
      const result = run(['check', dist, ...option])

      expect(result.code).toBe(0)
      expect(result.stdout).toMatch(/^android export,/)
    },
  )

  it('gives exit code 2 and the command for a platform that the folder does not have', () => {
    writeFor('web')
    const result = run(['check', dist, '--platform', 'ios'])

    expect(result).toMatchObject({ code: 2, stdout: '' })
    expect(result.stderr).toContain('has no ios bundles')
    expect(result.stderr).toContain(
      'expo export --platform ios --source-maps --no-bytecode',
    )
  })

  it.each([[[]], [['--platform', 'android']]])(
    'names --no-bytecode for an export of Hermes bytecode, with %j',
    (option) => {
      const { files } = writeFor('android')
      const file = join(dist, files.index ?? '')
      renameSync(file, file.replace(/\.js$/, '.hbc'))
      const result = run(['check', dist, ...option])

      expect(result).toMatchObject({ code: 2, stdout: '' })
      expect(result.stderr).toContain('is Hermes bytecode')
      expect(result.stderr).toContain(
        'expo export --platform android --source-maps --no-bytecode',
      )
    },
  )

  it('reads the folder `dist` when the command line has no folder', () => {
    const result = run(['check'])

    // The tests run in the package folder, which has no export in `dist`.
    expect(result.code).toBe(2)
    expect(result.stderr).toMatch(/^deadwood: dist has no bundles/)
  })
})
