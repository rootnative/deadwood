import { posix } from 'node:path'

import type { Module } from '../export/types'
import { grouped } from '../report/text'
import type { Rule, RuleContext, RuleFinding } from './rule'

/** A module with fewer re-exports isn't a barrel. */
const MIN_EXPORTS = 20

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 10 * 1024

// The entry of a package: an index file at its root or in its build folders.
// A barrel at a subpath (`pkg/icons`) needs the `exports` of the package,
// which isn't in the export.
const ENTRY =
  /^(?:(?:dist|lib|src|build|es|esm|cjs|commonjs|module|modules)\/)*index\.[cm]?[jt]sx?$/

// One import or export statement with a specifier. The clause can't hold
// another statement: `export class A {}` then `export { B } from './b'`.
const STATEMENT =
  /\b(import|export)\s+(type\s+)?((?:(?!\b(?:import|export)\b)[\w\s{},*$])*?)\s*from\s*['"]([^'"]+)['"]/g
const LOCAL_EXPORT = /\bexport\s+(type\s+)?\{([^}]*)\}(?!\s*from\b)/g
const DECLARATION =
  /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|abstract\s+class|enum)\s+([\w$]+)/g
// What Metro can resolve a relative specifier to, after the specifier.
const RESOLVED =
  /^(?:\/index)?(?:\.(?:web|native|ios|android))?\.(?:[cm]?jsx?|tsx?|json)$/

interface Clause {
  /** Named bindings: `{ A, B as C }` gives A as A, and B as C. */
  names: { name: string; as: string }[]
  star: boolean
  namespace: string | null
  default: string | null
}

export const wholeLibrary: Rule = {
  id: 'whole-library',
  title: 'A whole library where the app imports a few of its exports',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/whole-library.md',
  check(context) {
    const findings: RuleFinding[] = []
    for (const barrel of context.graph.modules.values()) {
      const pkg = barrel.package
      if (pkg === null || !ENTRY.test(pathInPackage(barrel.path, pkg))) continue
      const exports = exportsOf(context, barrel)
      if (exports.size < MIN_EXPORTS) continue

      const names = namesInUse(context, barrel, pkg)
      if (!names || names.size === 0) continue
      if ([...names].some((name) => !exports.has(name))) continue
      if (names.size * 2 > exports.size) continue

      const keep = new Set(
        [...names].map((name) => exports.get(name) as Module),
      )
      const gone = context.removal(
        [barrel.id],
        [...keep].map((m) => m.id),
      )
      if (gone.gzip < MIN_SAVING) continue

      const modules = context.modulesOf(pkg)
      findings.push({
        subject: pkg,
        size: {
          bytes: modules.reduce((sum, m) => sum + m.bytes, 0),
          gzip: modules.reduce((sum, m) => sum + m.gzip, 0),
        },
        message: `the app imports ${grouped(names.size)} of its ${grouped(exports.size)} exports`,
        chain: context.chain([barrel.id]),
        fix:
          names.size === 1
            ? 'Import the name from its own file, if the package has an entry for it, or turn on tree shaking in Expo.'
            : `Import the ${grouped(names.size)} names from their own files, if the package has an entry for each, or turn on tree shaking in Expo.`,
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: {
          names: [...names].sort(),
          exports: exports.size,
          entry: barrel.path,
          keep: [...keep].map((m) => m.path).sort(),
        },
      })
    }
    return findings
  },
}

/** The path of a module in its package folder: `dist/index.js`. */
function pathInPackage(path: string, pkg: string): string {
  const posixPath = path.replaceAll('\\', '/')
  const folder = `/node_modules/${pkg}/`
  return posixPath.slice(posixPath.lastIndexOf(folder) + folder.length)
}

/**
 * The names that a barrel re-exports from the modules of its own package,
 * and the module of each name. A name of `export *` comes from the exports
 * of its module, one level deep.
 */
function exportsOf(context: RuleContext, barrel: Module): Map<string, Module> {
  const source = barrel.source ?? ''
  const exports = new Map<string, Module>()
  const locals = new Map<string, Module>()
  for (const [, kind, type, text, specifier] of source.matchAll(STATEMENT)) {
    if (type || !specifier || !kind) continue
    const target = resolve(context, barrel, specifier)
    if (!target) continue
    const clause = parseClause(text ?? '')
    if (kind === 'export') {
      if (clause.star && !clause.namespace) {
        for (const name of declaredIn(target)) exports.set(name, target)
      }
      if (clause.namespace) exports.set(clause.namespace, target)
      for (const { as } of clause.names) exports.set(as, target)
    } else {
      for (const { as } of clause.names) locals.set(as, target)
      if (clause.namespace) locals.set(clause.namespace, target)
      if (clause.default) locals.set(clause.default, target)
    }
  }
  for (const [, type, list] of source.matchAll(LOCAL_EXPORT)) {
    if (type) continue
    for (const { name, as } of parseClause(`{${list}}`).names) {
      const target = locals.get(name)
      if (target) exports.set(as, target)
    }
  }
  return exports
}

/** The dependency of the barrel in its own package that a specifier names. */
function resolve(
  context: RuleContext,
  barrel: Module,
  specifier: string,
): Module | undefined {
  if (!specifier.startsWith('.')) return undefined
  const base = posix.join(
    posix.dirname(barrel.path.replaceAll('\\', '/')),
    specifier,
  )
  for (const id of barrel.deps) {
    const dep = context.graph.modules.get(id)
    if (!dep || dep.package !== barrel.package) continue
    const path = dep.path.replaceAll('\\', '/')
    if (path === base) return dep
    if (path.startsWith(base) && RESOLVED.test(path.slice(base.length))) {
      return dep
    }
  }
  return undefined
}

/** The names that a module exports itself, with no `export *` and no default. */
function declaredIn(module: Module): string[] {
  const source = module.source ?? ''
  const names = [...source.matchAll(DECLARATION)].map((m) => m[1] as string)
  for (const [, type, list] of source.matchAll(LOCAL_EXPORT)) {
    if (!type) names.push(...parseClause(`{${list}}`).names.map((n) => n.as))
  }
  for (const [, kind, type, text] of source.matchAll(STATEMENT)) {
    if (kind !== 'export' || type) continue
    names.push(...parseClause(text ?? '').names.map((n) => n.as))
  }
  return names.filter((name) => name !== 'default')
}

/**
 * The names that the other modules import from the package. `null` when
 * one import can take any name: `import * as`, a default import,
 * `require()`, `import()`, `export *`, or an import that the source
 * doesn't show, such as through an alias.
 */
function namesInUse(
  context: RuleContext,
  barrel: Module,
  pkg: string,
): Set<string> | null {
  const names = new Set<string>()
  const call = new RegExp(
    `\\b(?:require|import)\\s*\\(\\s*['"]${pkg.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}['"]`,
  )
  for (const importer of context.dependents(barrel.id)) {
    if (importer.package === pkg || importer.source === null) return null
    if (call.test(importer.source)) return null
    const statements = [...importer.source.matchAll(STATEMENT)].filter(
      (s) => s[4] === pkg,
    )
    if (statements.length === 0) return null
    for (const [, , type, text] of statements) {
      if (type) continue
      const clause = parseClause(text ?? '')
      if (clause.star || clause.namespace || clause.default) return null
      for (const { name } of clause.names) names.add(name)
    }
  }
  return names
}

/** The bindings of `D, { A, B as C, type T }`, `* as NS` or `*`. */
function parseClause(text: string): Clause {
  const clause: Clause = {
    names: [],
    star: false,
    namespace: null,
    default: null,
  }
  const braces = /\{([^}]*)\}/.exec(text)
  for (const part of (braces?.[1] ?? '').split(',')) {
    const words = part.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0 || words[0] === 'type') continue
    const name = words[0] as string
    clause.names.push({ name, as: words[2] ?? name })
  }
  const rest = text.replace(/\{[^}]*\}/, '').trim()
  const namespace = /\*\s*as\s+([\w$]+)/.exec(rest)
  if (namespace) clause.namespace = namespace[1] as string
  else if (/\*/.test(rest)) clause.star = true
  const first = /^([\w$]+)\s*(?:,|$)/.exec(rest)
  if (first) clause.default = first[1] as string
  return clause
}
