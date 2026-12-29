import { describe, expect, it } from 'vitest'

import { version } from '../version'
import { formatJson } from './json'
import type { Report } from './report'

const REPORT: Report = {
  platform: 'web',
  total: { bytes: 3000, gzip: 1200 },
  bundles: { count: 1, bytes: 2000, gzip: 700 },
  assets: { count: 1, bytes: 1000, gzip: 500 },
  pages: [
    {
      file: 'index.html',
      bytes: 3400,
      gzip: 1300,
      html: { bytes: 400, gzip: 100 },
      scripts: { count: 1, bytes: 2000, gzip: 700 },
      fonts: { count: 1, bytes: 1000, gzip: 500 },
    },
  ],
  rules: ['icon-font'],
  findings: [
    {
      rule: 'icon-font',
      subject: '/assets/fonts/Icons.6e43.ttf',
      size: { bytes: 1000, gzip: 500 },
      saving: { bytes: 1200, gzip: 540 },
      message: 'the app draws 2 of 300 glyphs',
      chain: ['app/index.tsx', '@scope/icons'],
      fix: 'Draw the 2 icons as SVG paths.',
      docs: 'https://rootnative.org/deadwood/rules/icon-font/',
      data: {
        glyphCount: 300,
        usedGlyphs: ['/', 'home'],
        glyphsByPackage: {},
        fonts: ['/assets/fonts/Icons.6e43.ttf'],
      },
    },
  ],
  items: [
    {
      kind: 'asset',
      name: '/assets/fonts/Icons.6e43.ttf',
      bytes: 1000,
      gzip: 500,
      share: 0.4167,
      moduleCount: 1,
      chain: ['app/index.tsx', '@scope/icons'],
    },
    {
      kind: 'app',
      name: 'app',
      bytes: 900,
      gzip: 300,
      share: 0.25,
      moduleCount: 2,
      chain: [],
    },
  ],
  readProblems: [],
}

describe('formatJson', () => {
  it('gives the version and all of the report, with the sizes in bytes', () => {
    const text = formatJson(REPORT)

    expect(JSON.parse(text)).toEqual({
      version,
      ...REPORT,
      findings: [
        {
          ...REPORT.findings[0],
          subject: 'assets/fonts/Icons.6e43.ttf',
          data: {
            ...REPORT.findings[0]?.data,
            fonts: ['assets/fonts/Icons.6e43.ttf'],
          },
        },
      ],
      items: [
        { ...REPORT.items[0], name: 'assets/fonts/Icons.6e43.ttf' },
        REPORT.items[1],
      ],
    })
    expect(text.split('\n').slice(0, 7)).toEqual([
      '{',
      `  "version": "${version}",`,
      '  "platform": "web",',
      '  "total": {',
      '    "bytes": 3000,',
      '    "gzip": 1200',
      '  },',
    ])
    expect(text.endsWith('}\n')).toBe(true)
  })

  it('gives only the number of items of `top`, and all the findings', () => {
    const [finding] = REPORT.findings
    if (!finding) throw new Error('no finding')
    const findings = [finding, { ...finding, subject: '/assets/Other.ttf' }]
    const report = JSON.parse(
      formatJson({ ...REPORT, findings }, { top: 1 }),
    ) as Report

    expect(report.items.map((i) => i.kind)).toEqual(['asset'])
    expect(report.pages).toEqual(REPORT.pages)
    expect(report.findings.map((f) => f.subject)).toEqual([
      'assets/fonts/Icons.6e43.ttf',
      'assets/Other.ttf',
    ])
  })
})
