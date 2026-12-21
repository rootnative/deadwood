import type { Report } from './report'

export interface JsonOptions {
  /** How many of the heaviest items to give. The default is all of them. */
  top?: number
}

/** The report as JSON for a program or an AI agent. All sizes are in bytes. */
export function formatJson(report: Report, options: JsonOptions = {}): string {
  const items =
    options.top === undefined
      ? report.items
      : report.items.slice(0, options.top)
  return `${JSON.stringify({ ...report, items }, null, 2)}\n`
}
