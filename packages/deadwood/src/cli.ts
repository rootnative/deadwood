import { version } from './version'

export interface CliResult {
  /** 0 on success, 2 on a usage error. */
  code: number
  stdout: string
  stderr: string
}

const HELP = `deadwood ${version}
Finds the code and assets that a React Native or Expo app ships but doesn't use.

Usage:
  deadwood version     Print the version.
  deadwood help        Print this help.
`

/** Runs one command line, with no side effects. `bin.ts` writes the result. */
export function run(args: readonly string[]): CliResult {
  const [command] = args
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
  return {
    code: 2,
    stdout: '',
    stderr: `deadwood: "${command}" isn't a command. Run "deadwood help".\n`,
  }
}
