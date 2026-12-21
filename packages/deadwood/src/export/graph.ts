import type { Asset, ExportGraph, Module } from './types'

/**
 * The modules that the entry roots reach through their imports, async
 * imports too. The walk doesn't go into a module of `cut`.
 */
export function reachable(
  graph: ExportGraph,
  cut: ReadonlySet<number> = new Set(),
): Set<number> {
  const seen = new Set<number>()
  const stack = [...graph.roots]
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
  /** The gzip size of the assets, plus the gzip share of each module. */
  gzip: number
}

/**
 * What goes away when the app drops each import of the `cut` modules: the
 * modules that the entry roots reach now, and can't reach without them.
 * This is the base of a saving.
 */
export function removal(graph: ExportGraph, cut: Iterable<number>): Removal {
  const before = reachable(graph)
  const after = reachable(graph, new Set(cut))
  const gone = new Set([...before].filter((id) => !after.has(id)))

  const modules = [...graph.modules.values()].filter((m) => gone.has(m.id))
  const assets = [...graph.assets.values()].filter(
    (a) => a.modules.length > 0 && a.modules.every((id) => gone.has(id)),
  )
  const parts = [...modules, ...assets]
  return {
    modules,
    assets,
    bytes: parts.reduce((sum, part) => sum + part.bytes, 0),
    gzip: parts.reduce((sum, part) => sum + part.gzip, 0),
  }
}

/**
 * The shortest import chain from an entry root to `target`, as module ids.
 * `null` when no root reaches the module.
 */
export function chainTo(graph: ExportGraph, target: number): number[] | null {
  const parent = new Map<number, number | null>()
  for (const root of graph.roots) {
    if (graph.modules.has(root) && !parent.has(root)) parent.set(root, null)
  }
  const queue = [...parent.keys()]
  for (let at = 0; at < queue.length && !parent.has(target); at++) {
    const id = queue[at] as number
    for (const dep of graph.modules.get(id)?.deps ?? []) {
      if (parent.has(dep) || !graph.modules.has(dep)) continue
      parent.set(dep, id)
      queue.push(dep)
    }
  }
  if (!parent.has(target)) return null

  const chain: number[] = []
  for (
    let id: number | null = target;
    id !== null;
    id = parent.get(id) ?? null
  ) {
    chain.unshift(id)
  }
  return chain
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

// A `require.context` has a path such as `/app?ctx=fbaa43`. Metro makes it:
// it isn't a file that the user can open.
function isAppFile(module: Module) {
  return module.package === null && !module.path.includes('?ctx=')
}
