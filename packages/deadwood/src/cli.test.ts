import { describe, expect, it } from 'vitest'

import pkg from '../package.json'
import { run } from './cli'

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
