import type { Finding } from '../rules/rule'
import type { Budget, Count, Item, Report } from './report'

export interface TextOptions {
  /** How many of the heaviest items to print. The default is 10. */
  top?: number
}

const MAX_PAGES = 10
const ARROW = ' → '
const BYTECODE_NOTE =
  'The JavaScript is measured before Hermes compiles it. The app ships bytecode, which can be larger.'

/** The report as text for a person. All sizes are gzip sizes. */
export function formatText(report: Report, options: TextOptions = {}): string {
  const lines = [
    `${report.platform} export, sizes after gzip`,
    ...(report.platform === 'web' ? [] : [BYTECODE_NOTE]),
    '',
    `Total  ${kb(report.total.gzip)}  ${counted(report.bundles, 'bundle')}, ${counted(report.assets, 'asset')}`,
  ]

  if (report.pages.length > 0) {
    lines.push('', 'Pages')
    const pages = report.pages.slice(0, MAX_PAGES)
    const sizes = align(pages.map((page) => kb(page.gzip)))
    const files = pages.map((page) => page.file)
    const width = Math.max(...files.map((file) => file.length))
    pages.forEach((page, i) => {
      const parts = [
        `HTML ${kb(page.html.gzip)}`,
        counted(page.scripts, 'script'),
        ...(page.fonts.count > 0 ? [counted(page.fonts, 'font')] : []),
      ]
      lines.push(
        `  ${sizes[i]}  ${(files[i] ?? '').padEnd(width)}  ${parts.join(', ')}`,
      )
    })
    const more = report.pages.length - pages.length
    if (more > 0) lines.push(`  and ${more} more ${plural(more, 'page')}`)
  }

  lines.push('', ...findingLines(report.findings, report.rules.length))

  const items = report.items.slice(0, options.top ?? 10)
  if (items.length > 0) {
    lines.push('', `Heaviest: ${items.length} of ${report.items.length}`)
    const sizes = align(items.map((item) => kb(item.gzip)))
    const shares = align(items.map((item) => percent(item.share)))
    items.forEach((item, i) => {
      const start = `  ${sizes[i]}  ${shares[i]}  ${item.kind.padEnd(7)}  `
      lines.push(start + describe(item))
      if (item.chain.length > 1) {
        lines.push(' '.repeat(start.length) + item.chain.join(ARROW))
      }
    })
  }

  if (report.readProblems.length > 0) {
    lines.push('', 'deadwood could not read all of the export:')
    for (const problem of report.readProblems) lines.push(`  ${problem}`)
  }
  if (report.budget) lines.push('', verdict(report.budget))
  return `${lines.join('\n')}\n`
}

function findingLines(findings: Finding[], rules: number): string[] {
  if (findings.length === 0) {
    return [`No findings from ${grouped(rules)} ${plural(rules, 'rule')}.`]
  }
  const lines = [`Findings: ${grouped(findings.length)}`]
  const width = Math.max(...findings.map((f) => f.rule.length))
  const sizes = align(findings.map((f) => kb(f.size.gzip)))
  findings.forEach((f, i) => {
    const start = `  ${f.rule.padEnd(width)}  ${sizes[i]}  `
    const indent = ' '.repeat(start.length)
    const subject = f.subject.startsWith('/') ? fileName(f.subject) : f.subject
    lines.push(`${start}${subject}: ${f.message}`)
    if (f.chain.length > 1) lines.push(indent + f.chain.join(ARROW))
    lines.push(`${indent}Fix: ${f.fix} Saves about ${kb(f.saving.gzip)}.`)
    lines.push(indent + f.docs)
  })
  return lines
}

function verdict(budget: Budget): string {
  const subject =
    budget.page === null
      ? `the bundles and the assets are ${kb(budget.gzip)}`
      : `${budget.page} is ${kb(budget.gzip)}`
  const start = budget.over
    ? `Over the budget by ${kb(budget.gzip - budget.limit)}`
    : 'In the budget'
  return `${start}: ${subject}, and the budget is ${kb(budget.limit)}.`
}

function describe(item: Item): string {
  if (item.kind === 'asset') return fileName(item.name)
  const name = item.kind === 'app' ? 'your code' : item.name
  return `${name} (${grouped(item.moduleCount)} ${plural(item.moduleCount, 'module')})`
}

/** The file of an asset, with no folder and no content hash: `Icons.ttf`. */
function fileName(path: string): string {
  const file = path.split('/').pop() ?? path
  return file.replace(/\.[0-9a-f]{32}(?=\.[^.]+$)/, '')
}

function counted(part: Count, noun: string): string {
  return `${grouped(part.count)} ${plural(part.count, noun)} ${kb(part.gzip)}`
}

const plural = (count: number, noun: string) =>
  count === 1 ? noun : `${noun}s`

/** A size in KB of 1,024 bytes. Below 10 KB, with one decimal. */
export function kb(bytes: number): string {
  const value = bytes / 1024
  return value < 9.95 ? `${value.toFixed(1)} KB` : `${grouped(value)} KB`
}

const percent = (share: number) => `${(share * 100).toFixed(1)}%`

// Not `toLocaleString`: the output must not change with the locale of the system.
export function grouped(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, ',')
}

function align(cells: string[]): string[] {
  const width = Math.max(...cells.map((cell) => cell.length))
  return cells.map((cell) => cell.padStart(width))
}
