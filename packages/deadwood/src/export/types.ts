/** The module graph and the files of one platform of an `expo export`. */
export interface ExportGraph {
  /** The folder of the export. */
  dist: string
  platform: string
  bundles: Bundle[]
  modules: Map<number, Module>
  /** Each asset that a module uses, by its `path`. */
  assets: Map<string, Asset>
  /** The modules that the entry bundle runs (`__r(id)`). */
  roots: number[]
  /** For each async import: the module id and the bundle file that has it. */
  chunks: Map<number, string>
  /** Things that the reader can't explain. The graph is still usable. */
  problems: string[]
}

export interface Bundle {
  /** The path of the file in the export, such as `/_expo/static/js/web/entry-….js`. */
  file: string
  bytes: number
  /** The size after gzip at level 6, near what a static host sends. */
  gzip: number
  modules: number[]
  /** Bytes outside a module: the runtime, the entry calls and the comments. */
  overhead: number
}

export interface Module {
  id: number
  /** The path from the source map, such as `/node_modules/react/index.js`. */
  path: string
  /** The npm package, or `null` for app code. */
  package: string | null
  /** The bundle file that has the module. */
  bundle: string
  bytes: number
  /** A share of the bundle's gzip size by raw size: gzip sizes don't add up. */
  gzip: number
  deps: number[]
  /** The dependencies that load as a separate bundle. */
  asyncDeps: number[]
  /** The original source, when the source map has it. */
  source: string | null
  /** The module as it is in the bundle. */
  code: string
  /** The assets that the module exports, by their `path`. */
  assets: string[]
}

export interface Asset {
  /**
   * On the web, the path of the file in the export. On iOS and Android, a file
   * of the export has only a hash as its name, so this is the path that Metro
   * gives the source: `/assets/images/logo.png`.
   */
  path: string
  /**
   * The files in the export, by their path. An image on iOS and Android has
   * one for each scale.
   */
  files: string[]
  /** The size of all the files. */
  bytes: number
  gzip: number
  /** The SHA-256 of the files, in hex. `null` when the export has not all of them. */
  hash: string | null
  /** The modules that export the asset. */
  modules: number[]
}
