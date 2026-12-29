import { describe, expect, it } from 'vitest'

import type { Finding } from '../rules/rule'
import type { Item, PageWeight, Report } from './report'
import { formatText, kb } from './text'

const KB = 1024
const size = (gzipKb: number) => ({
  bytes: Math.round(gzipKb * KB * 3),
  gzip: Math.round(gzipKb * KB),
})

function page(file: string, html: number, js: number, font: number) {
  return {
    file,
    ...size(html + js + font),
    html: size(html),
    scripts: { count: 5, ...size(js) },
    fonts: { count: font > 0 ? 1 : 0, ...size(font) },
  } satisfies PageWeight
}

function item(
  kind: Item['kind'],
  name: string,
  gzipKb: number,
  moduleCount: number,
  chain: string[] = [],
): Item {
  return {
    kind,
    name,
    ...size(gzipKb),
    share: gzipKb / 1272,
    moduleCount,
    chain,
  }
}

const REPORT: Report = {
  platform: 'web',
  total: size(1272),
  bundles: { count: 7, ...size(682) },
  assets: { count: 13, ...size(590) },
  pages: [
    page('index.html', 24, 678, 581),
    page('docs/intro.html', 8.7, 654, 0),
  ],
  items: [
    item(
      'asset',
      '/assets/node_modules/@scope/icons/fonts/Icons.6e435534bd35da5fef04168860a9b8fa.ttf',
      581,
      1,
      ['app/_layout.tsx', 'ui-kit', '@scope/icons'],
    ),
    item('package', 'expo-router', 124, 391, ['expo-router']),
    item('app', 'app', 35, 49),
    item('package', 'tiny', 5.3, 1, ['app/index.tsx', 'tiny']),
    item('asset', '/assets/assets/logo.png', 0.4, 2, [
      'app/index.tsx',
      'assets/logo.png',
    ]),
  ],
  rules: ['icon-font'],
  findings: [],
  readProblems: [],
}

const ICON_FONT: Finding = {
  rule: 'icon-font',
  subject:
    '/assets/node_modules/@scope/icons/fonts/Icons.6e435534bd35da5fef04168860a9b8fa.ttf',
  size: size(581),
  saving: size(637),
  message: 'the app draws 26 of 7,448 glyphs',
  chain: ['app/_layout.tsx', 'ui-kit', '@scope/icons'],
  fix: 'Draw the 26 icons as SVG paths.',
  docs: 'https://rootnative.org/deadwood/rules/icon-font/',
  data: {},
}

const WHOLE_LIBRARY: Finding = {
  rule: 'whole-library',
  subject: 'lodash',
  size: size(24),
  saving: size(21),
  message: 'the app calls 3 of 300 functions',
  chain: ['lodash'],
  fix: 'Import each function from its own file.',
  docs: 'https://example.com/whole-library',
  data: {},
}

describe('formatText', () => {
  it('prints the export, its pages and the heaviest items', () => {
    expect(formatText(REPORT)).toBe(
      [
        'web export, sizes after gzip',
        '',
        'Total  1,272 KB  7 bundles 682 KB, 13 assets 590 KB',
        '',
        'Pages',
        '  1,283 KB  index.html       HTML 24 KB, 5 scripts 678 KB, 1 font 581 KB',
        '    663 KB  docs/intro.html  HTML 8.7 KB, 5 scripts 654 KB',
        '',
        'No findings from 1 rule.',
        '',
        'Heaviest: 5 of 5',
        '  581 KB  45.7%  asset    Icons.ttf',
        '                          app/_layout.tsx → ui-kit → @scope/icons',
        '  124 KB   9.7%  package  expo-router (391 modules)',
        '   35 KB   2.8%  app      your code (49 modules)',
        '  5.3 KB   0.4%  package  tiny (1 module)',
        '                          app/index.tsx → tiny',
        '  0.4 KB   0.0%  asset    logo.png',
        '                          app/index.tsx → assets/logo.png',
        '',
      ].join('\n'),
    )
  })

  it('prints only the number of items of `top`', () => {
    const text = formatText(REPORT, { top: 2 })

    expect(text).toContain('Heaviest: 2 of 5\n')
    expect(text).toContain('expo-router (391 modules)\n')
    expect(text).not.toContain('your code')
  })

  it('prints no page list for an export with no page, and one of each thing', () => {
    const report: Report = {
      ...REPORT,
      bundles: { count: 1, ...size(682) },
      assets: { count: 1, ...size(590) },
      pages: [],
      items: [],
    }

    expect(formatText(report)).toBe(
      [
        'web export, sizes after gzip',
        '',
        'Total  1,272 KB  1 bundle 682 KB, 1 asset 590 KB',
        '',
        'No findings from 1 rule.',
        '',
      ].join('\n'),
    )
  })

  it.each(['ios', 'android'])(
    'says that the JavaScript of %s is not the bytecode',
    (platform) => {
      const text = formatText({ ...REPORT, platform, pages: [], items: [] })

      expect(text).toBe(
        [
          `${platform} export, sizes after gzip`,
          'The JavaScript is measured before Hermes compiles it. The app ships bytecode, which can be larger.',
          '',
          'Total  1,272 KB  7 bundles 682 KB, 13 assets 590 KB',
          '',
          'No findings from 1 rule.',
          '',
        ].join('\n'),
      )
    },
  )

  it('prints each finding with its chain, its fix and its link', () => {
    const lines = formatText({
      ...REPORT,
      rules: ['icon-font', 'whole-library'],
      findings: [ICON_FONT, WHOLE_LIBRARY],
    }).split('\n')
    const indent = ' '.repeat(25)

    expect(lines.slice(7, 17)).toEqual([
      '',
      'Findings: 2',
      '  icon-font      581 KB  Icons.ttf: the app draws 26 of 7,448 glyphs',
      `${indent}app/_layout.tsx → ui-kit → @scope/icons`,
      `${indent}Fix: Draw the 26 icons as SVG paths. Saves about 637 KB.`,
      `${indent}https://rootnative.org/deadwood/rules/icon-font/`,
      '  whole-library   24 KB  lodash: the app calls 3 of 300 functions',
      `${indent}Fix: Import each function from its own file. Saves about 21 KB.`,
      `${indent}https://example.com/whole-library`,
      '',
    ])
    expect(lines[17]).toBe('Heaviest: 5 of 5')
  })

  it.each([
    [[], 'No findings from 0 rules.'],
    [['icon-font', 'whole-library'], 'No findings from 2 rules.'],
  ])(
    'gives the number of the rules %j when they find nothing',
    (rules, line) => {
      expect(formatText({ ...REPORT, rules }).split('\n')[8]).toBe(line)
    },
  )

  it('prints 10 pages, and the number of the others', () => {
    const pages = Array.from({ length: 12 }, (_, i) =>
      page(`p${i}.html`, 1, 100 - i, 0),
    )
    const lines = formatText({ ...REPORT, pages, items: [] }).split('\n')

    expect(lines.slice(4, 7)).toEqual([
      'Pages',
      '  101 KB  p0.html  HTML 1.0 KB, 5 scripts 100 KB',
      '  100 KB  p1.html  HTML 1.0 KB, 5 scripts 99 KB',
    ])
    expect(lines.slice(14, 17)).toEqual([
      '   92 KB  p9.html  HTML 1.0 KB, 5 scripts 91 KB',
      '  and 2 more pages',
      '',
    ])
  })

  it('prints the problems of the reader at the end', () => {
    const text = formatText({
      ...REPORT,
      readProblems: [
        'Module 1 (/app/a.ts) needs module 9, which no bundle has.',
      ],
    })

    expect(text.split('\n').slice(-4)).toEqual([
      '',
      'deadwood could not read all of the export:',
      '  Module 1 (/app/a.ts) needs module 9, which no bundle has.',
      '',
    ])
  })
})

describe('formatText with a budget', () => {
  const last = (report: Report) => formatText(report).split('\n').slice(-3)

  it('prints the heaviest page and the budget at the end, when over', () => {
    const budget = {
      limit: 900 * KB,
      page: 'index.html',
      gzip: 1283 * KB,
      over: true,
    }

    expect(last({ ...REPORT, readProblems: ['A problem.'], budget })).toEqual([
      '',
      'Over the budget by 383 KB: index.html is 1,283 KB, and the budget is 900 KB.',
      '',
    ])
  })

  it('prints the same parts when in the budget', () => {
    const budget = {
      limit: 1536 * KB,
      page: 'index.html',
      gzip: 1283 * KB,
      over: false,
    }

    expect(last({ ...REPORT, budget })).toEqual([
      '',
      'In the budget: index.html is 1,283 KB, and the budget is 1,536 KB.',
      '',
    ])
  })

  it('names the bundles and the assets for an export with no page', () => {
    const budget = {
      limit: 1272 * KB - 300,
      page: null,
      gzip: 1272 * KB,
      over: true,
    }

    expect(last({ ...REPORT, pages: [], budget })).toEqual([
      '',
      'Over the budget by 0.3 KB: the bundles and the assets are 1,272 KB, and the budget is 1,272 KB.',
      '',
    ])
  })
})

describe('kb', () => {
  it.each([
    [0, '0.0 KB'],
    [449, '0.4 KB'],
    [10_187, '9.9 KB'],
    [10_189, '10 KB'],
    [999 * KB, '999 KB'],
    [1_313_778, '1,283 KB'],
    [12_345_678, '12,056 KB'],
    [2_000_000 * KB, '2,000,000 KB'],
  ])('writes %d bytes as %s', (bytes, text) => {
    expect(kb(bytes)).toBe(text)
  })
})
