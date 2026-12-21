import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

import { DeadwoodError } from '../errors'
import type { Asset, Bundle, ExportGraph } from './types'

/** What one HTML page of a web export loads before the app does a request of its own. */
export interface Page {
  /** The HTML file in the export, such as `index.html`. */
  file: string
  bytes: number
  gzip: number
  /** The bundles of the script tags, in the order of the page. */
  bundles: Bundle[]
  /** The fonts that a module of those bundles exports. */
  fonts: Asset[]
  /** The HTML, the bundles and the fonts together. */
  total: { bytes: number; gzip: number }
}

const SCRIPT_SRC = /<script\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
const FONT = /\.(?:ttf|otf|woff2?)$/i

/**
 * Reads the weight of one page of a web export: the HTML, the bundles of its
 * script tags, and the fonts of those bundles. An image isn't in the count,
 * because it loads only when a screen shows it. A font is, because an icon
 * package usually loads its font when its module runs.
 */
export function readPage(graph: ExportGraph, file = 'index.html'): Page {
  const path = join(graph.dist, file)
  if (!existsSync(path)) {
    throw new DeadwoodError(`${graph.dist} has no ${file}.`)
  }
  const html = readFileSync(path)

  const bundles: Bundle[] = []
  for (const tag of html.toString('utf8').matchAll(SCRIPT_SRC)) {
    const bundle = bundleOf(graph, tag[1] ?? tag[2] ?? '')
    if (bundle && !bundles.includes(bundle)) bundles.push(bundle)
  }

  const fonts = new Set<Asset>()
  for (const bundle of bundles) {
    for (const id of bundle.modules) {
      for (const assetPath of graph.modules.get(id)?.assets ?? []) {
        const asset = graph.assets.get(assetPath)
        if (asset && FONT.test(asset.path)) fonts.add(asset)
      }
    }
  }

  const page: Page = {
    file,
    bytes: html.length,
    gzip: gzipSync(html, { level: 6 }).length,
    bundles,
    fonts: [...fonts],
    total: { bytes: 0, gzip: 0 },
  }
  for (const part of [page, ...page.bundles, ...page.fonts]) {
    page.total.bytes += part.bytes
    page.total.gzip += part.gzip
  }
  return page
}

/**
 * Each HTML page of the export that loads a bundle, the heaviest first. A
 * page with no bundle, such as a file from the `public` folder, isn't a
 * page of the app.
 */
export function readPages(graph: ExportGraph): Page[] {
  return readdirSync(graph.dist, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => readPage(graph, file.replaceAll('\\', '/')))
    .filter((page) => page.bundles.length > 0)
    .sort((a, b) => b.total.gzip - a.total.gzip || (a.file < b.file ? -1 : 1))
}

// The path can have a start that the export doesn't: the `baseUrl` of the
// app (`/docs/_expo/static/…`), or the address of a CDN.
function bundleOf(graph: ExportGraph, src: string): Bundle | undefined {
  const path = src.replace(/[?#].*$/, '')
  return graph.bundles.find((b) => `/${path}`.endsWith(b.file))
}
