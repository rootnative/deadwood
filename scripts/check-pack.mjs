// Checks the files that the published package would ship: each entry point of
// package.json (main, types, bin, exports), the README, the CHANGELOG, the
// LICENSE and llms.txt, and no other file outside `dist`. It packs with
// `--dry-run` and `--ignore-scripts`, so it builds nothing and publishes
// nothing: run it after the build.
//
//   node scripts/check-pack.mjs

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const folder = path.join(import.meta.dirname, '../packages/deadwood')
const MUST = ['README.md', 'CHANGELOG.md', 'LICENSE', 'llms.txt']
const MAY = /^dist\//
// Never in the package, also inside `dist`. `dist/index.js` is only for local
// scripts: the package has no import API.
const NEVER =
  /(^|\/)(src|testing|node_modules|\.turbo)\/|\.test\.|\.map$|^dist\/index\./

/** Each file path that package.json names as an entry point. */
function entryPoints(manifest) {
  const paths = []
  const add = (value) => {
    if (typeof value === 'string') paths.push(value)
    else if (value) {
      for (const [key, inner] of Object.entries(value)) {
        if (key !== './package.json') add(inner)
      }
    }
  }
  for (const key of ['main', 'types', 'bin', 'exports']) add(manifest[key])
  return [...new Set(paths.map((file) => path.posix.normalize(file)))]
}

const result = spawnSync(
  'npm',
  ['pack', '--dry-run', '--json', '--ignore-scripts'],
  { cwd: folder, encoding: 'utf8', shell: process.platform === 'win32' },
)
if (result.status !== 0) {
  console.error(`npm pack failed: ${result.stderr.trim()}`)
  process.exit(1)
}
const [packed] = JSON.parse(result.stdout)
const files = packed.files.map((file) => file.path)
const manifest = JSON.parse(
  readFileSync(path.join(folder, 'package.json'), 'utf8'),
)
console.log(
  `${packed.name}@${packed.version}: ${files.length} files, ${Math.round(packed.unpackedSize / 1000)} kB unpacked`,
)

const problems = [
  ...[...entryPoints(manifest), ...MUST]
    .filter((file) => !files.includes(file))
    .map((file) => `${file} isn't in the package.`),
  ...files
    .filter((file) => file !== 'package.json' && !MUST.includes(file))
    .filter((file) => !MAY.test(file) || NEVER.test(file))
    .map((file) => `${file} is in the package, but it must not be.`),
]
for (const problem of problems) console.error(`  FAIL: ${problem}`)
if (problems.length > 0) {
  console.error('Check "files" in packages/deadwood/package.json.')
  process.exit(1)
}
console.log('The package has its entry points and its files, and no other.')
