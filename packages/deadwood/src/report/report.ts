import { chainToAny, describeChain } from '../export/graph'
import { readPages } from '../export/page'
import type { ExportGraph, Module } from '../export/types'
import { rules as allRules } from '../rules/index'
import { type Finding, type Rule, runRules } from '../rules/rule'

export interface Size {
  bytes: number
  /** The size after gzip. For a module, a share of the gzip size of its bundle. */
  gzip: number
}

export interface Count extends Size {
  count: number
}

/** What `deadwood check` gives for one export. */
export interface Report {
  platform: string
  /** The bundles, and the assets that a module uses. */
  total: Size
  bundles: Count
  assets: Count
  /** Each HTML page that loads a bundle, the heaviest first. */
  pages: PageWeight[]
  /** The ids of the rules that checked the export. */
  rules: string[]
  /** What the rules found, the largest saving first. */
  findings: Finding[]
  /** Each package, each asset and the code of the app, the heaviest first. */
  items: Item[]
  /** What the reader couldn't read. The findings are in `findings`. */
  readProblems: string[]
  /** Only with a budget. */
  budget?: Budget
}

/** The size that a budget measures, and the result. */
export interface Budget {
  /** The limit, in bytes after gzip. */
  limit: number
  /**
   * The heaviest page: the budget measures its HTML, scripts and fonts.
   * `null` for an export with no page: the budget then measures the
   * bundles and the assets.
   */
  page: string | null
  gzip: number
  /** `true` when the size is above the limit. */
  over: boolean
}

export interface ReportOptions {
  /** A limit in bytes after gzip for the heaviest page. */
  budget?: number
  /** The rules that check the export. The default is all of them. */
  rules?: readonly Rule[]
}

/** What the browser loads for one page before the app does a request of its own. */
export interface PageWeight extends Size {
  file: string
  html: Size
  scripts: Count
  fonts: Count
}

export interface Item extends Size {
  kind: 'package' | 'asset' | 'app'
  /** The name of the package, the `path` of the asset, or `app`. */
  name: string
  /** The part of the gzip size of the export, from 0 to 1. */
  share: number
  /** The modules of the package or of the app, or the modules that use the asset. */
  moduleCount: number
  /**
   * The import that brings the item into the export, from the first file of
   * the app. Empty for the code of the app.
   */
  chain: string[]
}

/**
 * Measures an export: its size, its pages, what the rules find, and what it
 * has, the heaviest first.
 */
export function buildReport(
  graph: ExportGraph,
  options: ReportOptions = {},
): Report {
  const bundles = count(graph.bundles)
  const assets = count([...graph.assets.values()])
  const total = add(bundles, assets)

  const byPackage = new Map<string | null, Module[]>()
  for (const module of graph.modules.values()) {
    const group = byPackage.get(module.package)
    if (group) group.push(module)
    else byPackage.set(module.package, [module])
  }

  const items: Omit<Item, 'share'>[] = []
  for (const [name, modules] of byPackage) {
    items.push({
      kind: name === null ? 'app' : 'package',
      name: name ?? 'app',
      ...sum(modules),
      moduleCount: modules.length,
      chain:
        name === null
          ? []
          : chainOf(
              graph,
              modules.map((m) => m.id),
            ),
    })
  }
  for (const asset of graph.assets.values()) {
    items.push({
      kind: 'asset',
      name: asset.path,
      bytes: asset.bytes,
      gzip: asset.gzip,
      moduleCount: asset.modules.length,
      chain: chainOf(graph, asset.modules),
    })
  }

  const pages = readPages(graph).map((page) => ({
    file: page.file,
    ...page.total,
    html: { bytes: page.bytes, gzip: page.gzip },
    scripts: count(page.bundles),
    fonts: count(page.fonts),
  }))

  const rules = options.rules ?? allRules
  return {
    platform: graph.platform,
    total,
    bundles,
    assets,
    pages,
    rules: rules.map((rule) => rule.id),
    findings: runRules(graph, rules),
    items: items
      .map((item) => ({ ...item, share: shareOf(item.gzip, total.gzip) }))
      .sort((a, b) => b.gzip - a.gzip || (rank(a) < rank(b) ? -1 : 1)),
    readProblems: graph.problems,
    ...(options.budget !== undefined && {
      budget: measure(options.budget, pages, total),
    }),
  }
}

// `readPages` gives the heaviest page first.
function measure(limit: number, pages: PageWeight[], total: Size): Budget {
  const [heaviest] = pages
  const gzip = heaviest?.gzip ?? total.gzip
  return { limit, page: heaviest?.file ?? null, gzip, over: gzip > limit }
}

function chainOf(graph: ExportGraph, modules: number[]): string[] {
  const chain = chainToAny(graph, modules)
  return chain ? describeChain(graph, chain) : []
}

function sum(parts: Size[]): Size {
  return parts.reduce<Size>(add, { bytes: 0, gzip: 0 })
}

function count(parts: Size[]): Count {
  return { count: parts.length, ...sum(parts) }
}

function add(a: Size, b: Size): Size {
  return { bytes: a.bytes + b.bytes, gzip: a.gzip + b.gzip }
}

// Four decimals, so that the JSON output has no long fraction.
function shareOf(part: number, whole: number) {
  return whole === 0 ? 0 : Math.round((part / whole) * 10000) / 10000
}

// The order of two items with the same size must not change from run to run.
const rank = (item: { kind: string; name: string }) =>
  `${item.kind} ${item.name}`
