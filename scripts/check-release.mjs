// Checks that publishing this version now, to this dist-tag, is what was
// meant. The other gates check the tree; this script checks the release. The
// release workflow runs it after it sets the version.
//
//   node scripts/check-release.mjs --version 0.0.0-alpha.2 --dist-tag latest [--dry-run]
//
// - npm is new enough for `npm stage publish` with trusted publishing.
// - The version is x.y.z or x.y.z-alpha.N, and the package has it.
// - The CHANGELOG has a dated section and a link for it. With --dry-run, a
//   missing one is a warning, so a dry run can come before the notes.
// - The tag deadwood@<version> doesn't exist yet. A CI checkout needs
//   `fetch-depth: 0` for this.
// - A prerelease on `latest` doesn't replace a stable release there.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const PACKAGE = 'packages/deadwood'
const REPOSITORY = 'https://github.com/rootnative/deadwood'
const MINIMUM_NPM = '11.15.0'

const argument = (name) => {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? undefined : process.argv[at + 1]
}
const requested = argument('version')
const distTag = argument('dist-tag')
const dryRun = process.argv.includes('--dry-run')
if (requested === undefined || distTag === undefined) {
  console.error(
    'Usage: node scripts/check-release.mjs --version <x.y.z> --dist-tag <tag> [--dry-run]',
  )
  process.exit(2)
}

const problems = []
const warnings = []

const isOlder = (version, minimum) => {
  const left = version.split('-')[0].split('.').map(Number)
  const right = minimum.split('.').map(Number)
  const at = left.findIndex((number, i) => number !== right[i])
  return at !== -1 && left[at] < right[at]
}
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const read = (file) => readFileSync(join(root, PACKAGE, file), 'utf8')

// An older npm doesn't try trusted publishing: it finds no token and fails
// with a 404 that names neither cause.
const npmVersion = execFileSync('npm', ['--version'], {
  encoding: 'utf8',
}).trim()
if (isOlder(npmVersion, MINIMUM_NPM)) {
  problems.push(
    `npm ${npmVersion} can't stage a publish with trusted publishing. Pin npm ${MINIMUM_NPM} or later in release-manual.yml.`,
  )
}

if (!/^\d+\.\d+\.\d+(-alpha\.\d+)?$/.test(requested)) {
  problems.push(
    `${requested} isn't a deadwood version: give x.y.z, or x.y.z-alpha.N before the first stable release.`,
  )
}

const tag = `deadwood@${requested}`
const manifest = JSON.parse(read('package.json'))
if (manifest.version !== requested) {
  problems.push(
    `You asked for ${requested}, but ${PACKAGE}/package.json has ${manifest.version}.`,
  )
}

// Git on Windows checks out text files with CRLF line ends.
const changelog = read('CHANGELOG.md').replace(/\r\n/g, '\n')
const hasLine = (pattern) => new RegExp(`^${pattern}$`, 'm').test(changelog)
const notes = dryRun ? warnings : problems
if (!hasLine(`## \\[${escape(requested)}\\] - \\d{4}-\\d{2}-\\d{2}`)) {
  notes.push(
    `${PACKAGE}/CHANGELOG.md has no "## [${requested}] - <date>" section.`,
  )
}
const link = `[${requested}]: ${REPOSITORY}/releases/tag/${tag}`
if (!hasLine(escape(link))) {
  notes.push(`${PACKAGE}/CHANGELOG.md has no link "${link}".`)
}
if (!hasLine('## \\[Unreleased\\]')) {
  problems.push(
    `${PACKAGE}/CHANGELOG.md has no "## [Unreleased]" section. Keep it above the version.`,
  )
}

const tagExists = () => {
  try {
    execFileSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`], {
      cwd: root,
      stdio: 'ignore',
    })
    return true
  } catch {
    return false
  }
}
if (tagExists()) {
  problems.push(
    `The tag ${tag} exists. If ${requested} is on npm, give a new version: npm never takes a version twice. ` +
      `If it isn't, an earlier run pushed the tag and then failed to publish. Delete the tag and run again: ` +
      `git push --delete origin ${tag} && git tag -d ${tag}`,
  )
}

/** The version on `latest`. `null` when there is none, `undefined` when the lookup fails. */
const latestOnRegistry = () => {
  try {
    const output = execFileSync(
      'npm',
      ['view', manifest.name, 'dist-tags.latest'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim()
    return output === '' ? null : output
  } catch (error) {
    return /E404/.test(error.stderr ?? '') ? null : undefined
  }
}

// `npm install` takes `latest`. While no stable version exists, the alphas
// go there. A prerelease must not replace a stable release as the default.
const prerelease = requested.includes('-')
if (prerelease && distTag === 'latest') {
  const latest = latestOnRegistry()
  if (latest === undefined) {
    problems.push(
      `${requested} is a prerelease for \`latest\`, and the registry lookup failed, so this can't tell if it replaces a stable release. Check the network, or pick alpha.`,
    )
  } else if (latest !== null && !latest.includes('-')) {
    problems.push(
      `${requested} is a prerelease and would replace the stable ${latest} on \`latest\`. Pick alpha.`,
    )
  }
}
if (!prerelease && distTag !== 'latest') {
  warnings.push(
    `${requested} is stable but goes to \`${distTag}\`, so \`npm install ${manifest.name}\` won't install it.`,
  )
}

const inActions = process.env.GITHUB_ACTIONS === 'true'
for (const message of warnings) {
  console.error(`${inActions ? '::warning::' : 'Warning: '}${message}`)
}
for (const message of problems) {
  console.error(`${inActions ? '::error::' : 'Error: '}${message}`)
}

if (problems.length > 0) process.exit(1)
console.log(
  `Ready to release ${requested} as ${tag} on \`${distTag}\`, with npm ${npmVersion}.`,
)
