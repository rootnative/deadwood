import {
  chainToAny,
  describeChain,
  removal,
  type Removal,
} from '../export/graph'
import type { ExportGraph, Module } from '../export/types'
import type { Size } from '../report/report'

/**
 * One check of an export. A rule is one file in `src/rules/`, with its
 * tests next to it and its page in `docs/rules/`.
 */
export interface Rule {
  /** The id in kebab case, such as `icon-font`. */
  id: string
  /** What the rule finds, in a few words. */
  title: string
  /** The link to the page of the rule. */
  docs: string
  check(context: RuleContext): RuleFinding[]
}

/** What a rule gives for one problem. `runRules` adds the id and the link. */
export interface RuleFinding {
  /** The path of an asset or a module in the export, or the name of a package. */
  subject: string
  /** The size of the subject now. */
  size: Size
  /** What is wrong, with no size: `the app draws 26 of 7,448 glyphs`. */
  message: string
  /** The import that brings the subject in, from the first file of the app. */
  chain: string[]
  /** What to change: `Draw the 26 icons as SVG paths.` */
  fix: string
  /** What the export loses with the fix, less what the fix adds. */
  saving: Size
  /** The facts of the rule, for a program or an AI agent. */
  data?: Record<string, unknown>
  /**
   * What the fix removes, when the saving comes from `removal()`. A finding
   * with a smaller saving whose subject is in it doesn't show: one fix, one
   * finding.
   */
  removes?: Removal
}

/** One problem of an export, as `deadwood check` gives it. */
export interface Finding {
  rule: string
  subject: string
  size: Size
  saving: Size
  message: string
  chain: string[]
  fix: string
  docs: string
  data: Record<string, unknown>
}

/** What a rule can ask about an export. */
export interface RuleContext {
  graph: ExportGraph
  /** The modules that import the module, by id. */
  dependents(id: number): Module[]
  /** The modules of a package, or of the app for `null`, by id. */
  modulesOf(pkg: string | null): Module[]
  /**
   * What goes away when the app drops each import of the `cut` modules.
   * The modules of `keep` stay, as when the fix imports them directly.
   */
  removal(cut: Iterable<number>, keep?: Iterable<number>): Removal
  /**
   * The import that brings the nearest of the `targets` into the export,
   * from the first file of the app. Empty when no entry reaches them.
   */
  chain(targets: Iterable<number>): string[]
}

/**
 * Runs each rule on the export. The largest saving comes first, and each
 * subject shows one time: a finding doesn't show when a finding with a
 * larger saving has the same subject or removes it.
 */
export function runRules(
  graph: ExportGraph,
  rules: readonly Rule[],
): Finding[] {
  const context = createContext(graph)
  const findings: { finding: Finding; removes?: Removal }[] = []
  for (const rule of rules) {
    let found: RuleFinding[]
    try {
      found = rule.check(context)
    } catch (error) {
      throw new Error(`The rule ${rule.id} failed: ${messageOf(error)}`, {
        cause: error,
      })
    }
    for (const f of found) {
      findings.push({
        finding: {
          rule: rule.id,
          subject: f.subject,
          size: f.size,
          saving: f.saving,
          message: f.message,
          chain: f.chain,
          fix: f.fix,
          docs: rule.docs,
          data: f.data ?? {},
        },
        removes: f.removes,
      })
    }
  }
  findings.sort(
    ({ finding: a }, { finding: b }) =>
      b.saving.gzip - a.saving.gzip ||
      compare(a.rule, b.rule) ||
      compare(a.subject, b.subject),
  )

  const covered = new Set<string>()
  const shown: Finding[] = []
  for (const { finding, removes } of findings) {
    if (covered.has(finding.subject)) continue
    shown.push(finding)
    covered.add(finding.subject)
    for (const subject of subjectsOf(context, removes)) covered.add(subject)
  }
  return shown
}

/** The paths of the modules and assets, and each package that goes in full. */
function subjectsOf(context: RuleContext, removes?: Removal): string[] {
  if (!removes) return []
  const gone = new Set(removes.modules.map((m) => m.id))
  const packages = new Set(removes.modules.map((m) => m.package))
  return [
    ...removes.modules.map((m) => m.path),
    ...removes.assets.map((a) => a.path),
    ...[...packages].filter(
      (pkg): pkg is string =>
        pkg !== null && context.modulesOf(pkg).every((m) => gone.has(m.id)),
    ),
  ]
}

/** The context of `runRules`. It reads the graph one time for all rules. */
export function createContext(graph: ExportGraph): RuleContext {
  const byId = (a: Module, b: Module) => a.id - b.id
  const importers = new Map<number, Module[]>()
  const byPackage = new Map<string | null, Module[]>()
  for (const module of graph.modules.values()) {
    for (const dep of module.deps) push(importers, dep, module)
    push(byPackage, module.package, module)
  }
  for (const list of [...importers.values(), ...byPackage.values()]) {
    list.sort(byId)
  }

  return {
    graph,
    dependents: (id) => importers.get(id) ?? [],
    modulesOf: (pkg) => byPackage.get(pkg) ?? [],
    removal: (cut, keep) => removal(graph, cut, keep),
    chain: (targets) => {
      const chain = chainToAny(graph, targets)
      return chain ? describeChain(graph, chain) : []
    },
  }
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

// Not `localeCompare`: the order must not change with the locale of the system.
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
