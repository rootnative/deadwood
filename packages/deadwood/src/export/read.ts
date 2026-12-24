import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

import { DeadwoodError } from '../errors'
import { packageOf } from './package-of'
import type { Asset, Bundle, ExportGraph, Module } from './types'

interface IndexMap {
  sections?: {
    offset: { line: number; column: number }
    map: { sources?: (string | null)[]; sourcesContent?: (string | null)[] }
  }[]
}

// The end of a Metro module: `},<id>,[<dependency ids>]);`, or for a
// require.context `},<id>,{"0":12,…,"paths":{"12":"/_expo/…/x.js"}});`.
const MODULE_END = /\},(\d+),(\[[\d,null]*\]|\{[^;]*?\})\);/g
// What a bundle can have after a module: entry calls and comments.
const AFTER_MODULE = /^(?:\s|__r\(\d+\);?|\/\/#[^\n]*)*$/
const ASSET_PATH = /"(\/assets\/[^"?]+)"/g

const gzipSize = (data: Buffer) => gzipSync(data, { level: 6 }).length

/**
 * Reads the module graph of one platform of an `expo export --source-maps`.
 * Each source map of Metro is an index map with one section for each
 * module: the section gives the file and the start of the module, and the
 * end of the module gives its id and its dependencies.
 */
export function readExport(dist: string, platform = 'web'): ExportGraph {
  const folder = `/_expo/static/js/${platform}`
  const dir = join(dist, folder)
  const names = isFolder(dir)
    ? readdirSync(dir)
        .filter((n) => n.endsWith('.js'))
        .sort()
    : []
  if (names.length === 0) {
    throw new DeadwoodError(
      `${dist} has no ${platform} bundles in ${folder.slice(1)}. Run \`expo export --platform ${platform} --source-maps\`, and give its output folder.`,
    )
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

  for (const name of names) {
    const mapFile = join(dir, `${name}.map`)
    if (!existsSync(mapFile)) {
      throw new DeadwoodError(
        `${name} has no source map. Run \`expo export\` with \`--source-maps\`.`,
      )
    }
    readBundle(
      graph,
      `${folder}/${name}`,
      readFileSync(join(dir, name)),
      readMap(mapFile),
    )
  }

  shareGzip(graph)
  findMissingDependencies(graph)
  readAssets(graph)
  return graph
}

function readBundle(
  graph: ExportGraph,
  file: string,
  data: Buffer,
  map: IndexMap,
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
  if (!map.sections) {
    graph.problems.push(
      `${name}: the source map has no sections, so its modules are unknown.`,
    )
    bundle.overhead = data.length
    return
  }

  const code = data.toString('utf8')
  const lineStarts = [0]
  for (let i = 0; i < code.length; i++)
    if (code.charCodeAt(i) === 10) lineStarts.push(i + 1)
  // Source map offsets count UTF-16 code units, as JavaScript strings do.
  const starts = map.sections.map((s) => ({
    at: (lineStarts[s.offset.line] ?? code.length) + s.offset.column,
    path: s.map.sources?.[0] ?? null,
    source: s.map.sourcesContent?.[0] ?? null,
  }))

  let moduleBytes = 0
  const rest: string[] = []
  starts.forEach((start, k) => {
    const end = starts[k + 1]?.at ?? code.length
    const text = code.slice(start.at, end)
    const last = /^\s*__d\(/.test(text)
      ? [...text.matchAll(MODULE_END)].at(-1)
      : undefined
    if (!last || start.path === null) {
      // A script section, such as the runtime or a polyfill.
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
      assets: assetPaths(graph.dist, moduleCode),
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

function assetPaths(dist: string, code: string): string[] {
  const paths = new Set([...code.matchAll(ASSET_PATH)].map((m) => m[1] ?? ''))
  // App code can hold a plain string that names a folder, such as "/assets/images".
  return [...paths].filter((path) => !isFolder(join(dist, path)))
}

function readAssets(graph: ExportGraph) {
  for (const m of graph.modules.values()) {
    for (const path of m.assets) {
      let asset = graph.assets.get(path)
      if (!asset) {
        asset = readAsset(graph, path)
        graph.assets.set(path, asset)
      }
      asset.modules.push(m.id)
    }
  }
}

function readAsset(graph: ExportGraph, path: string): Asset {
  const file = join(graph.dist, path)
  if (!existsSync(file)) {
    graph.problems.push(`The export has no file for the asset ${path}.`)
    return { path, bytes: 0, gzip: 0, hash: null, modules: [] }
  }
  const data = readFileSync(file)
  return {
    path,
    bytes: data.length,
    gzip: gzipSize(data),
    hash: createHash('sha256').update(data).digest('hex'),
    modules: [],
  }
}

function readMap(file: string): IndexMap {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as IndexMap
  } catch {
    throw new DeadwoodError(`${file} isn't a source map in JSON.`)
  }
}

function isFolder(path: string) {
  return existsSync(path) && statSync(path).isDirectory()
}
