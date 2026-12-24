import { gzipSync } from 'node:zlib'

import type { Asset, Bundle, ExportGraph, Module } from './types'

/**
 * The modules that the entry roots reach through their imports, async
 * imports too. The walk doesn't go into a module of `cut`. It also starts
 * at each module of `extra`, as if an entry imports it.
 */
export function reachable(
  graph: ExportGraph,
  cut: ReadonlySet<number> = new Set(),
  extra: Iterable<number> = [],
): Set<number> {
  const seen = new Set<number>()
  const stack = [...graph.roots, ...extra]
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    if (seen.has(id) || cut.has(id)) continue
    const module = graph.modules.get(id)
    if (!module) continue
    seen.add(id)
    stack.push(...module.deps)
  }
  return seen
}

/** What an export loses when the app drops some modules. */
export interface Removal {
  /** The dropped modules, and the modules that only they kept in the export. */
  modules: Module[]
  /** The assets that only those modules export. */
  assets: Asset[]
  /** The bytes of the modules and the assets. */
  bytes: number
  /** The gzip size of the assets, plus what each bundle loses after gzip. */
  gzip: number
}

/**
 * What goes away when the app drops each import of the `cut` modules: the
 * modules that the entry roots reach now, and can't reach without them.
 * This is the base of a saving. The modules of `keep` stay, as when the
 * fix imports them in place of a module of `cut`.
 */
export function removal(
  graph: ExportGraph,
  cut: Iterable<number>,
  keep: Iterable<number> = [],
): Removal {
  const before = reachable(graph)
  const after = reachable(graph, new Set(cut), keep)
  const gone = new Set([...before].filter((id) => !after.has(id)))

  const modules = [...graph.modules.values()].filter((m) => gone.has(m.id))
  const assets = [...graph.assets.values()].filter(
    (a) => a.modules.length > 0 && a.modules.every((id) => gone.has(id)),
  )
  return {
    modules,
    assets,
    bytes: [...modules, ...assets].reduce((sum, part) => sum + part.bytes, 0),
    gzip: assets.reduce((sum, a) => sum + a.gzip, gzipLoss(graph, gone)),
  }
}

/**
 * How much smaller the bundles are after gzip without the modules. The sum
 * of the gzip shares can be far off: a share goes by raw size, and some
 * modules compress much better than others.
 */
function gzipLoss(graph: ExportGraph, gone: ReadonlySet<number>): number {
  let loss = 0
  for (const bundle of graph.bundles) {
    const kept = bundle.modules.filter((id) => !gone.has(id))
    if (kept.length === bundle.modules.length) continue
    let full = fullSizes.get(bundle)
    if (full === undefined) {
      full = gzipOf(graph, bundle.modules)
      fullSizes.set(bundle, full)
    }
    loss += full - gzipOf(graph, kept)
  }
  return loss
}

// Each rule asks for the loss of the same bundles, and gzip is slow.
const fullSizes = new WeakMap<Bundle, number>()

function gzipOf(graph: ExportGraph, ids: number[]): number {
  if (ids.length === 0) return 0
  const code = ids.map((id) => graph.modules.get(id)?.code ?? '').join('\n')
  return gzipSync(code, { level: 6 }).length
}

/**
 * The shortest import chain from an entry root to `target`, as module ids.
 * `null` when no root reaches the module.
 */
export function chainTo(graph: ExportGraph, target: number): number[] | null {
  return chainToAny(graph, [target])
}

/**
 * The shortest import chain from an entry root to the nearest module of
 * `targets`. For the modules of a package, it is the import that brings
 * the package into the export. `null` when no root reaches one of them.
 */
export function chainToAny(
  graph: ExportGraph,
  targets: Iterable<number>,
): number[] | null {
  const wanted = new Set(targets)
  const parent = new Map<number, number | null>()
  for (const root of graph.roots) {
    if (graph.modules.has(root) && !parent.has(root)) parent.set(root, null)
  }
  const queue = [...parent.keys()]
  let found = queue.find((id) => wanted.has(id))
  for (let at = 0; at < queue.length && found === undefined; at++) {
    const id = queue[at] as number
    for (const dep of importsOf(graph, id)) {
      if (parent.has(dep) || !graph.modules.has(dep)) continue
      parent.set(dep, id)
      queue.push(dep)
      if (wanted.has(dep)) {
        found = dep
        break
      }
    }
  }
  if (found === undefined) return null

  const chain: number[] = []
  for (
    let id: number | null = found;
    id !== null;
    id = parent.get(id) ?? null
  ) {
    chain.unshift(id)
  }
  return chain
}

// Metro sorts the routes of a `require.context` by name, so `+not-found`
// comes before `_layout`. A layout runs before its routes. With two chains
// of the same length, show the one through the layout, then through the
// route nearest to the root, and through a `+` file only when no other is.
function importsOf(graph: ExportGraph, id: number): number[] {
  const module = graph.modules.get(id)
  if (!module) return []
  if (!isContext(module)) return module.deps
  const rank = (dep: number) => {
    const path = graph.modules.get(dep)?.path ?? ''
    const file = path.split('/').pop() ?? ''
    const kind = file.startsWith('_layout.') ? 0 : file.startsWith('+') ? 2 : 1
    return kind * 1000 + path.split('/').length
  }
  return [...module.deps].sort((a, b) => rank(a) - rank(b))
}

/**
 * An import chain for a person: it starts at the first file of the app, and
 * gives each package one time. The steps before the app (the router, the
 * list of routes) say nothing about the cause.
 */
export function describeChain(graph: ExportGraph, chain: number[]): string[] {
  const modules = chain
    .map((id) => graph.modules.get(id))
    .filter((m): m is Module => m !== undefined)
  const firstAppFile = modules.findIndex(isAppFile)
  const labels: string[] = []
  for (const m of firstAppFile === -1 ? modules : modules.slice(firstAppFile)) {
    const label = m.package ?? m.path.replace(/^\//, '')
    if (labels.at(-1) !== label) labels.push(label)
  }
  return labels
}

function isAppFile(module: Module) {
  return module.package === null && !isContext(module)
}

// A `require.context` has a path such as `/app?ctx=fbaa43`. Metro makes it:
// it isn't a file that the user can open.
function isContext(module: Module) {
  return module.path.includes('?ctx=')
}
