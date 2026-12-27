import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'

/** One module of a test export. */
export interface ModuleSpec {
  id: number
  /** The path in the source map, such as `/app/index.tsx` or `/node_modules/react/index.js`. */
  path: string
  deps?: number[]
  /**
   * Async imports: the module id, and the name of the bundle that has it.
   * The module gets the dependency object of a `require.context`.
   */
  asyncDeps?: Record<number, string>
  /** The body of the module function. */
  body?: string
  /** Adds this many characters that gzip can't make much smaller. */
  padding?: number
  /** The original source in the source map. `null` leaves it out. The default is the body. */
  source?: string | null
  /** `false` leaves the module out of the mappings of a flat source map. */
  mapped?: boolean
  /**
   * Makes an asset module: it exports this path, and the helper writes the
   * file. Two assets with the same `seed` have the same bytes. The default
   * seed is the module id. `header` comes first in the file, such as the
   * header of an image, and the noise fills the rest of `bytes`.
   *
   * An export for iOS or Android gets the native form: a `registerAsset()`
   * call, and files with only a hash as their name. There, `path` has no
   * hash, and `scales` adds the files of an image after the first one.
   */
  asset?: {
    path: string
    bytes: number
    form?: 'string' | 'uri'
    seed?: number
    header?: Buffer
    scales?: { bytes: number; header?: Buffer }[]
  }
}

/** One bundle file of a test export. */
export interface BundleSpec {
  /** The start of the file name, such as `entry` or `__common`. */
  name: string
  modules?: ModuleSpec[]
  /** Script sections before the modules, as in the runtime bundle. */
  scripts?: { path: string; code: string }[]
  /** The modules that the bundle runs at its end, as `__r(id)`. */
  roots?: number[]
  /** `flat` writes one list of sources, as Expo SDK 57 does. `none` writes no map. */
  map?: 'index' | 'flat' | 'none'
}

export interface ExportSpec {
  platform?: string
  /** The `experiments.baseUrl` of the app, such as `/docs`. It comes before each path in the code and the pages, and not in the file names. */
  baseUrl?: string
  /** Puts each module function in parentheses, as some versions of the minifier do. */
  parentheses?: boolean
  bundles: BundleSpec[]
  /** Each HTML page (`index.html`, `docs/intro.html`), with the names of the bundles that it loads. The default is `index.html` with all of them on the web, and no page on iOS and Android. */
  pages?: Record<string, string[]>
}

export interface WrittenExport {
  dist: string
  /** The path in the export of each bundle, by its name. */
  files: Record<string, string>
}

/**
 * Writes a small export in the format of `expo export --source-maps` for one
 * platform: Metro bundles with an index source map each, the asset files, and
 * the HTML pages of the web. The tests of the reader and of each rule use it, so a test
 * needs no app and no build.
 */
export function writeExport(dist: string, spec: ExportSpec): WrittenExport {
  const platform = spec.platform ?? 'web'
  const baseUrl = spec.baseUrl ?? ''
  const folder = `/_expo/static/js/${platform}`
  mkdirSync(join(dist, folder), { recursive: true })

  // The file names come first: a require.context names the file of another bundle.
  const files: Record<string, string> = {}
  for (const b of spec.bundles) {
    const ids = (b.modules ?? []).map((m) => m.id).join(',')
    files[b.name] = `${folder}/${b.name}-${md5(`${b.name}:${ids}`)}.js`
  }
  const fileOf = (name: string): string => {
    const file = files[name]
    if (file === undefined) throw new Error(`No bundle named ${name}`)
    return file
  }
  const urlOf = (name: string) => `${baseUrl}${fileOf(name)}`
  // The source map URL of an iOS or Android bundle has the address of the dev server.
  const mapHost = platform === 'web' ? '' : 'http://localhost:8081'

  for (const b of spec.bundles) {
    let code = ''
    const sections: Section[] = []
    const add = (path: string, source: string | null, text: string) => {
      sections.push({
        offset: positionAfter(code),
        map: sectionMap(path, source),
      })
      code += text
    }
    for (const s of b.scripts ?? []) add(s.path, s.code, `${s.code}\n`)
    for (const m of b.modules ?? []) {
      const assetFiles = assetFilesOf(m, platform)
      const body = bodyOf(m, platform, baseUrl, Object.keys(assetFiles))
      add(
        m.path,
        m.source === undefined ? body : m.source,
        moduleText(m, body, urlOf, spec.parentheses),
      )
      for (const [path, data] of Object.entries(assetFiles)) {
        const file = join(dist, path)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, data)
      }
    }
    for (const id of b.roots ?? []) code += `__r(${id});\n`
    const file = fileOf(b.name)
    code += `//# sourceMappingURL=${mapHost}${urlOf(b.name)}.map`
    writeFileSync(join(dist, file), code)

    const map = b.map ?? 'index'
    if (map === 'index') {
      writeJson(join(dist, `${file}.map`), { version: 3, sections })
    } else if (map === 'flat') {
      const unmapped = (b.modules ?? []).filter((m) => m.mapped === false)
      writeJson(join(dist, `${file}.map`), {
        version: 3,
        sources: sections.map((s) => s.map.sources[0]),
        sourcesContent: sections.map((s) => s.map.sourcesContent[0]),
        names: [],
        mappings: flatMappings(sections, new Set(unmapped.map((m) => m.path))),
      })
    }
  }

  const pages =
    spec.pages ??
    (platform === 'web'
      ? { 'index.html': spec.bundles.map((b) => b.name) }
      : {})
  for (const [page, names] of Object.entries(pages)) {
    const scripts = names
      .map((n) => `<script src="${urlOf(n)}" defer></script>`)
      .join('')
    mkdirSync(dirname(join(dist, page)), { recursive: true })
    writeFileSync(
      join(dist, page),
      `<!DOCTYPE html><html><head>${scripts}</head><body><div id="root"></div></body></html>`,
    )
  }

  return { dist, files }
}

interface Section {
  offset: { line: number; column: number }
  map: ReturnType<typeof sectionMap>
}

function sectionMap(path: string, source: string | null) {
  return {
    version: 3,
    sources: [path],
    sourcesContent: [source],
    names: [],
    mappings: '',
  }
}

/** One segment at the start of each section that isn't in `unmapped`. */
function flatMappings(
  sections: Section[],
  unmapped: ReadonlySet<string>,
): string {
  const lines: string[] = []
  let last = 0
  sections.forEach(({ offset, map }, i) => {
    while (lines.length <= offset.line) lines.push('')
    if (unmapped.has(map.sources[0] ?? '')) return
    lines[offset.line] = `A${encodeVlq(i - last)}AA`
    last = i
  })
  return lines.join(';')
}

function encodeVlq(value: number): string {
  let rest = value < 0 ? (-value << 1) | 1 : value << 1
  let out = ''
  do {
    out += ALPHABET[(rest & 31) | (rest > 31 ? 32 : 0)]
    rest >>>= 5
  } while (rest > 0)
  return out
}

/** The line and the column (in UTF-16 code units, as in a source map) where `code` ends. */
function positionAfter(code: string) {
  const lastBreak = code.lastIndexOf('\n')
  return {
    line: code.split('\n').length - 1,
    column: code.length - (lastBreak + 1),
  }
}

/** The data of each file of the asset, by its path in the export. */
function assetFilesOf(m: ModuleSpec, platform: string): Record<string, Buffer> {
  if (!m.asset) return {}
  const { path, seed = m.id, scales = [] } = m.asset
  const data = [m.asset, ...scales].map(({ bytes, header }, i) => {
    const start = header ?? Buffer.alloc(0)
    const rest = Math.max(0, bytes - start.length)
    return Buffer.concat([start, noiseBytes(rest, seed + i * 1000)])
  })
  if (platform === 'web') return { [path]: data[0] as Buffer }
  return Object.fromEntries(data.map((d) => [`/assets/${md5(d)}`, d]))
}

function registerAsset(path: string, files: string[]): string {
  const { dir, name, ext } = posix.parse(path)
  const hashes = files.map((file) => posix.basename(file))
  const fields = [
    '__packager_asset:!0',
    `httpServerLocation:"${dir}"`,
    'width:1',
    'height:1',
    `scales:${JSON.stringify(files.map((_, i) => i + 1))}`,
    `hash:"${md5(hashes.join(''))}"`,
    `name:"${name}"`,
    `type:"${ext.slice(1)}"`,
    `fileHashes:${JSON.stringify(hashes)}`,
  ]
  return `m.exports=r(d[0]).registerAsset({${fields.join(',')}})`
}

function bodyOf(
  m: ModuleSpec,
  platform: string,
  baseUrl: string,
  assetFiles: string[],
): string {
  let body = m.body
  const url = `${baseUrl}${m.asset?.path}`
  if (body === undefined && m.asset && platform !== 'web') {
    body = registerAsset(url, assetFiles)
  } else if (body === undefined && m.asset) {
    body =
      m.asset.form === 'uri'
        ? `"use strict";m.exports={uri:"${url}",width:1,height:1,toString(){return this.uri}}`
        : `"use strict";m.exports="${url}"`
  }
  body ??= '"use strict";m.exports={}'
  if (m.padding) body += `;var p="${noise(m.padding, m.id)}"`
  return body
}

function moduleText(
  m: ModuleSpec,
  body: string,
  urlOf: (name: string) => string,
  parentheses = false,
): string {
  let deps = `[${(m.deps ?? []).join(',')}]`
  if (m.asyncDeps) {
    const asyncIds = Object.keys(m.asyncDeps).map(Number)
    const all = [...(m.deps ?? []), ...asyncIds]
    const object: Record<string, unknown> = Object.fromEntries(
      all.map((d, i) => [String(i), d]),
    )
    object.paths = Object.fromEntries(
      Object.entries(m.asyncDeps).map(([id, name]) => [id, urlOf(name)]),
    )
    deps = JSON.stringify(object)
  }
  const factory = `function(g,r,i,a,m,e,d){${body}}`
  return `__d(${parentheses ? `(${factory})` : factory},${m.id},${deps});\n`
}

const md5 = (data: string | Buffer) =>
  createHash('md5').update(data).digest('hex')

function writeJson(file: string, value: unknown) {
  writeFileSync(file, JSON.stringify(value))
}

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Characters from a fixed generator, so the same spec gives the same bytes. */
export function noise(length: number, seed: number): string {
  let out = ''
  for (const byte of noiseBytes(length, seed)) out += ALPHABET[byte >> 2]
  return out
}

/** Bytes from a fixed generator that gzip can't make smaller. */
export function noiseBytes(length: number, seed: number): Buffer {
  const out = Buffer.alloc(length)
  let state = seed + 1
  for (let i = 0; i < length; i++) {
    // A plain `*` goes past 2^53 and loses the low bits, and then the output repeats.
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    // The low bits of this generator repeat in short cycles: only the top byte is safe.
    out[i] = state >>> 24
  }
  return out
}
