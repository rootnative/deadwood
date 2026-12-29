import { version } from '../version'
import type { Report } from './report'

export interface JsonOptions {
  /** How many of the heaviest items to give. The default is all of them. */
  top?: number
}

/**
 * The report as JSON for a program or an AI agent, with the version of
 * deadwood. All sizes are in bytes. A path loses its first `/`: a program
 * would read `/app/index.tsx` as an absolute path.
 */
export function formatJson(report: Report, options: JsonOptions = {}): string {
  const items =
    options.top === undefined
      ? report.items
      : report.items.slice(0, options.top)
  return `${JSON.stringify({ version, ...report, items }, withoutSlash, 2)}\n`
}

const withoutSlash = (_key: string, value: unknown) =>
  typeof value === 'string' ? value.replace(/^\/(?=.)/, '') : value
