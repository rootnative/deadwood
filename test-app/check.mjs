// Exports the app for the web, iOS and Android, runs the built deadwood on
// each platform, and compares what it finds with the list below. Build
// deadwood first: `pnpm run build` in the root.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { makeAssets } from './make-assets.mjs'

// `_node_modules` is the folder above the app: this app is in a workspace.
const FONTS = '/assets/_node_modules'
const EXPECTED = [
  `icon-font ${FONTS}/@react-native-vector-icons/material-design-icons/fonts/MaterialDesignIcons.ttf`,
  `icon-font ${FONTS}/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf`,
  'duplicate-asset /assets/generated/a/logo.png',
  'large-asset /assets/generated/photo.png',
  'large-json /test-app/generated/table.json',
]

const here = import.meta.dirname
const deadwood = join(here, '../packages/deadwood/dist/bin.js')
const expo = createRequire(import.meta.url).resolve('expo/bin/cli')

makeAssets(join(here, 'generated'))
execFileSync(
  process.execPath,
  [
    expo,
    'export',
    '--platform',
    'all',
    '--source-maps',
    '--no-bytecode',
    '--output-dir',
    'dist',
  ],
  {
    cwd: here,
    stdio: 'inherit',
    env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
  },
)

let failed = false
for (const platform of ['web', 'ios', 'android']) {
  const output = execFileSync(
    process.execPath,
    [deadwood, 'check', 'dist', '--platform', platform, '--json'],
    { cwd: here, encoding: 'utf8' },
  )
  const report = JSON.parse(output)
  const found = report.findings.map(
    // Only the web has a content hash in the name of an asset.
    (f) => `${f.rule} ${f.subject.replace(/\.[0-9a-f]{32}(?=\.[^./]+$)/, '')}`,
  )
  const lines = [
    ...EXPECTED.filter((f) => !found.includes(f)).map((f) => `missing: ${f}`),
    ...found.filter((f) => !EXPECTED.includes(f)).map((f) => `extra: ${f}`),
    ...report.problems.map((p) => `problem: ${p}`),
  ]
  if (found.length !== new Set(found).size)
    lines.push('a finding is there twice')
  console.log(
    lines.length === 0
      ? `ok      ${platform}: ${found.length} findings`
      : `failed  ${platform}\n  ${lines.join('\n  ')}`,
  )
  if (lines.length > 0) failed = true
}
process.exitCode = failed ? 1 : 0
