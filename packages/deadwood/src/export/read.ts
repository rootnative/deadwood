import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

import { DeadwoodError } from '../errors'
import { packageOf } from './package-of'
import type { Asset, Bundle, ExportGraph, Module } from './types'

export const PLATFORMS = ['web', 'ios', 'android'] as const
export type Platform = (typeof PLATFORMS)[number]

const BUNDLES = '_expo/static/js'

interface FlatMap {
  sources?: (string | null)[]
  sourcesContent?: (string | null)[]
  mappings?: string
}

interface SourceMap extends FlatMap {
  sections?: { offset: { line: number; column: number }; map: FlatMap }[]
}

/** Where a module or a script starts in the bundle, and the file it comes from. */
interface Start {
  at: number
  path: string | null
  source: string | null
}

// The end of a Metro module: `},<id>,[<dependency ids>]);`, or for a
// require.context `},<id>,{"0":12,…,"paths":{"12":"/_expo/…/x.js"}});`.
// Some versions of the minifier put the function in parentheses: `}),<id>,…`.
const MODULE_END = /\}\)?,(\d+),(\[[\d,null]*\]|\{[^;]*?\})\);/g
// What a bundle can have after a module: entry calls and comments.
const AFTER_MODULE = /^(?:\s|__r\(\d+\);?|\/\/#[^\n]*)*$/
const SOURCE_MAP_URL = /\/\/# sourceMappingURL=(\S+)/g
// How an asset module of iOS and Android exports its asset. The keys have
// quotes when the export isn't minified.
const REGISTER_ASSET =
  /\bregisterAsset\(\s*(\{\s*"?__packager_asset\b[\s\S]*?\})\s*\)/

const gzipSize = (data: Buffer) => gzipSync(data, { level: 6 }).length

/** The command that makes an export that deadwood can read. */
export const exportCommand = (platform: string) =>
  `npx expo export --platform ${platform} --source-maps${platform === 'web' ? '' : ' --no-bytecode'}`

/** The platforms that have a bundle in the export, also as Hermes bytecode. */
export function platformsOf(dist: string): Platform[] {
  return PLATFORMS.filter((platform) =>
    filesIn(join(dist, BUNDLES, platform)).some((n) => /\.(?:js|hbc)$/.test(n)),
  )
}

/**
 * Reads the module graph of one platform of an `expo export --source-maps`.
 * The source map gives the file and the start of each module, and the end of
 * the module gives its id and its dependencies.
 */
export function readExport(dist: string, platform = 'web'): ExportGraph {
  const folder = `/${BUNDLES}/${platform}`
  const dir = join(dist, folder)
  const files = filesIn(dir)
  const names = files.filter((n) => n.endsWith('.js')).sort()
  if (names.length === 0) {
    const cause = files.some((n) => n.endsWith('.hbc'))
      ? `The ${platform} bundle in ${dist} is Hermes bytecode, which deadwood can't read. Export it with \`--no-bytecode\``
      : `${dist} has no ${platform} bundles in ${folder.slice(1)}. Make an export`
    throw new DeadwoodError(`${cause}: \`${exportCommand(platform)}\`.`)
  }

  const graph: ExportGraph = {
    dist,
    platform,
    bundles: [],
    modules: new Map(),
    assets: new Map(),
    roots: [],
    chunks: new Map(),
    problems: [],
  }

  let baseUrl = ''
  for (const name of names) {
    const mapFile = join(dir, `${name}.map`)
    if (!existsSync(mapFile)) {
      throw new DeadwoodError(
        `${name} has no source map. Run \`expo export\` with \`--source-maps\`.`,
      )
    }
    const file = `${folder}/${name}`
    const data = readFileSync(join(dir, name))
    baseUrl ||= baseUrlOf(data.toString('utf8'), file)
    readBundle(graph, file, data, readMap(mapFile))
  }
  for (const [id, chunk] of graph.chunks) {
    graph.chunks.set(id, withoutBase(chunk, baseUrl))
  }

  shareGzip(graph)
  findMissingDependencies(graph)
  readAssets(graph, baseUrl)
  return graph
}

/**
 * The `experiments.baseUrl` of the app, or an empty string. Expo writes it
 * before each path in the code, but the files of the export don't have it.
 * On iOS and Android, the URL also has the address of the dev server.
 */
function baseUrlOf(code: string, file: string): string {
  const url = [...code.matchAll(SOURCE_MAP_URL)].at(-1)?.[1] ?? ''
  const path = url.replace(/^https?:\/\/[^/]+/, '')
  const end = `${file}.map`
  return path.endsWith(end) ? path.slice(0, -end.length) : ''
}

const withoutBase = (path: string, baseUrl: string) =>
  path.startsWith(`${baseUrl}/`) ? path.slice(baseUrl.length) : path

function readBundle(
  graph: ExportGraph,
  file: string,
  data: Buffer,
  map: SourceMap,
) {
  const name = file.split('/').pop()
  const bundle: Bundle = {
    file,
    bytes: data.length,
    gzip: gzipSize(data),
    modules: [],
    overhead: 0,
  }
  graph.bundles.push(bundle)

  const code = data.toString('utf8')
  const starts = map.sections
    ? sectionStarts(map.sections, code)
    : flatStarts(map, code)
  if (!starts) {
    graph.problems.push(
      `${name}: the source map doesn't match the modules, so they are unknown.`,
    )
    bundle.overhead = data.length
    return
  }

  let moduleBytes = 0
  let unread = 0
  const rest: string[] = []
  starts.forEach((start, k) => {
    const end = starts[k + 1]?.at ?? code.length
    const text = code.slice(start.at, end)
    const isModule = /^\s*__d\(/.test(text)
    const last = isModule ? [...text.matchAll(MODULE_END)].at(-1) : undefined
    if (!last || start.path === null) {
      // Without `__d`, it's a script section, such as the runtime or a polyfill.
      if (isModule) unread++
      rest.push(text)
      return
    }
    const moduleEnd = last.index + last[0].length
    const after = text.slice(moduleEnd)
    rest.push(after)
    if (!AFTER_MODULE.test(after)) {
      graph.problems.push(
        `${name}: unknown code after module ${last[1]} (${start.path}).`,
      )
    }

    const id = Number(last[1])
    const deps = parseDependencies(last[2] ?? '[]')
    if (!deps) {
      graph.problems.push(
        `${name}: can't read the dependencies of module ${id} (${start.path}).`,
      )
    }
    const moduleCode = text.slice(0, moduleEnd)
    const bytes = Buffer.byteLength(moduleCode)
    moduleBytes += bytes
    const module: Module = {
      id,
      path: start.path,
      package: packageOf(start.path),
      bundle: file,
      bytes,
      gzip: 0,
      deps: deps?.deps ?? [],
      asyncDeps: deps?.asyncDeps ?? [],
      source: start.source,
      code: moduleCode,
      assets: [],
    }
    const twin = graph.modules.get(id)
    if (twin)
      graph.problems.push(
        `Module ${id} is in two bundles: ${twin.bundle} and ${file}.`,
      )
    graph.modules.set(id, module)
    bundle.modules.push(id)
    for (const [asyncId, chunk] of Object.entries(deps?.paths ?? {})) {
      graph.chunks.set(Number(asyncId), chunk)
    }
  })
  if (unread > 0) {
    graph.problems.push(
      `${name}: can't read ${unread} of its ${unread + bundle.modules.length} modules.`,
    )
  }
  // The code before the first section, such as a banner, counts as overhead too.
  rest.push(code.slice(0, starts[0]?.at ?? code.length))

  bundle.overhead = data.length - moduleBytes
  for (const text of rest) {
    for (const call of text.matchAll(/__r\((\d+)\)/g)) {
      const id = Number(call[1])
      if (!graph.roots.includes(id)) graph.roots.push(id)
    }
  }
}

/** An index map has one section for each module and each script. */
function sectionStarts(
  sections: NonNullable<SourceMap['sections']>,
  code: string,
): Start[] {
  const lineStarts = lineStartsOf(code)
  // Source map offsets count UTF-16 code units, as JavaScript strings do.
  return sections.map((s) => ({
    at: (lineStarts[s.offset.line] ?? code.length) + s.offset.column,
    path: s.map.sources?.[0] ?? null,
    source: s.map.sourcesContent?.[0] ?? null,
  }))
}

/**
 * A flat map, as in Expo SDK 57, has one list of sources: the scripts, then
 * the modules in the order of the bundle. Each module starts on a new line. A
 * module with no code of its own, such as a file of types, has no mapping, so
 * only the order gives its file. The mappings of the other modules must
 * agree with the order: `null` when they don't.
 */
function flatStarts(map: FlatMap, code: string): Start[] | null {
  const sources = map.sources ?? []
  const lineStarts = lineStartsOf(code)
  const lines = [...lineStarts.keys()].filter((line) =>
    code.startsWith('__d(', lineStarts[line]),
  )
  const scripts = sources.length - lines.length
  const mapped = firstSources(map.mappings ?? '')
  const inOrder = lines.every(
    (line, k) => (mapped[line] ?? scripts + k) === scripts + k,
  )
  const hasMapping = lines.some((line) => mapped[line] !== undefined)
  if (scripts < 0 || !inOrder || (lines.length > 0 && !hasMapping)) return null
  return lines.map((line, k) => ({
    at: lineStarts[line] as number,
    path: sources[scripts + k] ?? null,
    source: map.sourcesContent?.[scripts + k] ?? null,
  }))
}

function lineStartsOf(code: string): number[] {
  const starts = [0]
  for (let i = 0; i < code.length; i++)
    if (code.charCodeAt(i) === 10) starts.push(i + 1)
  return starts
}

/** For each line of a bundle, the index of the first source in its mappings. */
function firstSources(mappings: string): (number | undefined)[] {
  let source = 0
  return mappings.split(';').map((line) => {
    let first: number | undefined
    for (const segment of line.split(',')) {
      // Each segment gives the change from the segment before it.
      const change = decodeVlq(segment)[1]
      if (change === undefined) continue
      source += change
      first ??= source
    }
    return first
  })
}

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** The numbers of one segment: https://tc39.es/ecma426/#sec-base64-vlq */
function decodeVlq(segment: string): number[] {
  const numbers: number[] = []
  let value = 0
  let shift = 0
  for (const char of segment) {
    const digit = BASE64.indexOf(char)
    value |= (digit & 31) << shift
    shift += 5
    if (digit & 32) continue
    numbers.push(value & 1 ? -(value >>> 1) : value >>> 1)
    value = shift = 0
  }
  return numbers
}

function parseDependencies(raw: string) {
  if (raw.startsWith('[')) {
    const deps = raw
      .slice(1, -1)
      .split(',')
      .filter((d) => d !== '' && d !== 'null')
      .map(Number)
    return { deps, asyncDeps: [], paths: {} }
  }
  try {
    const object = JSON.parse(raw) as Record<string, unknown>
    const deps = Object.keys(object)
      .filter((key) => /^\d+$/.test(key))
      .map((key) => object[key])
      .filter((value): value is number => typeof value === 'number')
    const paths = (object.paths ?? {}) as Record<string, string>
    return { deps, asyncDeps: Object.keys(paths).map(Number), paths }
  } catch {
    return null
  }
}

/** Gives each module a share of its bundle's gzip size by raw size. The overhead keeps its share. */
function shareGzip(graph: ExportGraph) {
  for (const bundle of graph.bundles) {
    for (const id of bundle.modules) {
      const m = graph.modules.get(id) as Module
      m.gzip = Math.round((m.bytes / bundle.bytes) * bundle.gzip)
    }
  }
}

function findMissingDependencies(graph: ExportGraph) {
  for (const m of graph.modules.values()) {
    for (const dep of m.deps) {
      if (!graph.modules.has(dep)) {
        graph.problems.push(
          `Module ${m.id} (${m.path}) needs module ${dep}, which no bundle has.`,
        )
      }
    }
  }
}

type AssetFiles = Pick<Asset, 'path' | 'files'>

function readAssets(graph: ExportGraph, baseUrl: string) {
  const assetsOf = graph.platform === 'web' ? webAssets : nativeAssets
  for (const m of graph.modules.values()) {
    for (const { path, files } of assetsOf(graph, m, baseUrl)) {
      let asset = graph.assets.get(path)
      if (!asset) {
        asset = readAsset(graph, path, files)
        graph.assets.set(path, asset)
      }
      asset.modules.push(m.id)
      m.assets.push(path)
    }
  }
}

function webAssets(
  graph: ExportGraph,
  m: Module,
  baseUrl: string,
): AssetFiles[] {
  const base = baseUrl.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
  const assetPath = new RegExp(`"${base}(/assets/[^"?]+)"`, 'g')
  const paths = new Set([...m.code.matchAll(assetPath)].map((a) => a[1] ?? ''))
  return (
    [...paths]
      // App code can hold a plain string that names a folder, such as "/assets/images".
      .filter((path) => !isFolder(join(graph.dist, path)))
      .map((path) => ({ path, files: [path] }))
  )
}

function nativeAssets(
  graph: ExportGraph,
  m: Module,
  baseUrl: string,
): AssetFiles[] {
  const call = REGISTER_ASSET.exec(m.code)?.[1]
  if (call === undefined) return []
  const folder = field(call, 'httpServerLocation')
  const name = field(call, 'name')
  const type = field(call, 'type')
  const hashes = field(call, 'fileHashes')
  if (
    typeof folder !== 'string' ||
    typeof name !== 'string' ||
    typeof type !== 'string' ||
    !Array.isArray(hashes) ||
    hashes.length === 0
  ) {
    graph.problems.push(`Can't read the asset of module ${m.id} (${m.path}).`)
    return []
  }
  return [
    {
      path: `${withoutBase(folder, baseUrl)}/${name}.${type}`,
      files: hashes.map((hash) => `/assets/${hash}`),
    },
  ]
}

/** The value of a key in an object literal: a string, or an array with no arrays in it. */
function field(object: string, key: string): unknown {
  const value = new RegExp(
    `[{,]\\s*"?${key}"?\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|\\[[^\\]]*\\])`,
  ).exec(object)?.[1]
  if (value === undefined) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function readAsset(graph: ExportGraph, path: string, files: string[]): Asset {
  const found = files.filter((file) => existsSync(join(graph.dist, file)))
  const complete = found.length === files.length
  if (!complete) {
    graph.problems.push(`The export has no file for the asset ${path}.`)
  }
  const asset: Asset = {
    path,
    files: found,
    bytes: 0,
    gzip: 0,
    hash: null,
    modules: [],
  }
  const hash = createHash('sha256')
  for (const file of found) {
    const data = readFileSync(join(graph.dist, file))
    asset.bytes += data.length
    asset.gzip += gzipSize(data)
    hash.update(data)
  }
  if (complete) asset.hash = hash.digest('hex')
  return asset
}

function readMap(file: string): SourceMap {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as SourceMap
  } catch {
    throw new DeadwoodError(`${file} isn't a source map in JSON.`)
  }
}

function filesIn(dir: string): string[] {
  return isFolder(dir) ? readdirSync(dir) : []
}

function isFolder(path: string) {
  return existsSync(path) && statSync(path).isDirectory()
}
