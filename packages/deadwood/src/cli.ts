import { inspect } from 'node:util'

import { DeadwoodError } from './errors'
import {
  PLATFORMS,
  type Platform,
  exportCommand,
  platformsOf,
  readExport,
} from './export/read'
import { formatJson } from './report/json'
import { buildReport } from './report/report'
import { parseSize } from './report/size'
import { formatText } from './report/text'
import { version } from './version'

export interface CliResult {
  /** 0 on success, 1 when the export is over the budget, 2 when there is no report. */
  code: number
  stdout: string
  stderr: string
}

const ISSUES = 'https://github.com/rootnative/deadwood/issues'

const HELP = `deadwood ${version}
Finds the code and assets that a React Native or Expo app ships but doesn't use.

Usage:
  deadwood check [dist]   Find what an export ships but doesn't use, and list
                          its heaviest packages and assets. The default
                          folder is dist.
  deadwood version        Print the version.
  deadwood help           Print this help.

Options of check:
  --budget <size>         Give exit code 1 when the heaviest page is above
                          this size after gzip, such as 900kb or 1.5mb.
                          With no page, as on iOS and Android, it
                          measures the total.
  --platform <name>       web, ios or android. You need it only when the
                          folder has more than one of them.
  --json                  Print JSON for a program or an AI agent.
  --top <number>          How many items to list. The default is 10, and
                          all of them with --json.

Make the export with one of:
  ${exportCommand('web')}
  ${exportCommand('ios')}
  ${exportCommand('android')}
`

/** Runs one command line. It writes nothing: `bin.ts` writes the result. */
export function run(args: readonly string[]): CliResult {
  const [command, ...rest] = args
  if (
    command === undefined ||
    command === 'help' ||
    command === '--help' ||
    command === '-h'
  ) {
    return { code: 0, stdout: HELP, stderr: '' }
  }
  if (command === 'version' || command === '--version' || command === '-v') {
    return { code: 0, stdout: `${version}\n`, stderr: '' }
  }
  if (command === 'check') return check(rest)
  return usageError(`"${command}" isn't a command. Run "deadwood help".`)
}

function check(args: readonly string[]): CliResult {
  if (args.includes('--help') || args.includes('-h')) {
    return { code: 0, stdout: HELP, stderr: '' }
  }
  let dist: string | undefined
  let top: number | undefined
  let budget: number | undefined
  let platform: Platform | undefined
  let json = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string
    const [name, inline] = arg.startsWith('--') ? arg.split('=', 2) : [arg]
    if (name === '--top') {
      const value = inline ?? args[++i] ?? ''
      if (!/^[1-9]\d*$/.test(value)) {
        return usageError('--top needs a number from 1, such as "--top 20".')
      }
      top = Number(value)
    } else if (name === '--budget') {
      const size = parseSize(inline ?? args[++i] ?? '')
      if (size === null) {
        return usageError(
          '--budget needs a size with a unit, such as "--budget 900kb".',
        )
      }
      budget = size
    } else if (name === '--platform') {
      const value = inline ?? args[++i]
      platform = PLATFORMS.find((p) => p === value)
      if (!platform) {
        return usageError(
          '--platform needs web, ios or android, such as "--platform ios".',
        )
      }
    } else if (name === '--json') {
      if (inline !== undefined) return usageError('--json takes no value.')
      json = true
    } else if (arg.startsWith('-')) {
      return usageError(
        `"${name}" isn't an option of check. Run "deadwood help".`,
      )
    } else if (dist === undefined) {
      dist = arg
    } else {
      return usageError(
        `check reads one export, but it got two folders: ${dist} and ${arg}.`,
      )
    }
  }

  try {
    const folder = dist ?? 'dist'
    const graph = readExport(folder, platform ?? onlyPlatform(folder))
    // A report with no module says "No findings", which looks like a good result.
    if (graph.modules.size === 0) {
      throw new DeadwoodError(
        [
          `can't read the modules of ${folder}.`,
          ...graph.problems,
          `Tell us about it: ${ISSUES}`,
        ].join('\n  '),
      )
    }
    const report = buildReport(graph, { budget })
    const stdout = json
      ? formatJson(report, { top })
      : formatText(report, { top })
    return { code: report.budget?.over ? 1 : 0, stdout, stderr: '' }
  } catch (error) {
    if (error instanceof DeadwoodError) return usageError(error.message)
    return unexpectedError(error)
  }
}

function onlyPlatform(dist: string): Platform {
  const [first, ...others] = platformsOf(dist)
  if (!first) {
    throw new DeadwoodError(
      `${dist} has no bundles in _expo/static/js. Make an export: \`${exportCommand('web')}\`. For ios and android, run "deadwood help".`,
    )
  }
  if (others.length > 0) {
    throw new DeadwoodError(
      `${dist} has more than one platform: ${[first, ...others].join(', ')}. Choose one, such as "--platform ${first}".`,
    )
  }
  return first
}

function usageError(message: string): CliResult {
  return { code: 2, stdout: '', stderr: `deadwood: ${message}\n` }
}

// Node.js ends with exit code 1 when nothing catches an error. That code says
// "over the budget" here.
function unexpectedError(error: unknown): CliResult {
  const message = error instanceof Error ? error.message : String(error)
  return {
    code: 2,
    stdout: '',
    stderr: `deadwood: an unexpected error stopped the check: ${message}\n  Tell us about it: ${ISSUES}\n\n${inspect(error)}\n`,
  }
}
