import { posix } from 'node:path'

import type { Module } from '../export/types'
import { grouped } from '../report/text'
import { parseClause, statementsOf } from '../source/imports'
import type { Rule, RuleContext, RuleFinding } from './rule'

/** A module with fewer re-exports isn't a barrel. */
const MIN_EXPORTS = 10

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 10 * 1024

// The usual entry of a package: an index file at its root or in its build
// folders.
const ENTRY =
  /^(?:(?:dist|lib|src|build|es|esm|cjs|commonjs|module|modules)\/)*index\.[cm]?[jt]sx?$/

const LOCAL_EXPORT = /\bexport\s+(type\s+)?\{([^}]*)\}(?!\s*from\b)/g
const DECLARATION =
  /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|abstract\s+class|enum)\s+([\w$]+)/g
// The forms that Babel gives `export { default as A } from './a'` in CommonJS.
const COMMONJS_EXPORT =
  /\bdefineProperty\(\s*exports,\s*['"]([\w$]+)['"],\s*\{\s*enumerable:\s*true,\s*get:\s*function\s*\(\)\s*\{\s*return\s+([\w$]+)\.[\w$]+;?\s*\}/g
const COMMONJS_REQUIRE =
  /\b(?:var|let|const)\s+([\w$]+)\s*=\s*(?:[\w$]+\(\s*)?require\(\s*['"](\.[^'"]+)['"]\s*\)/g
// What Metro can resolve a relative specifier to, after the specifier.
const RESOLVED =
  /^(?:\/index)?(?:\.(?:web|native|ios|android))?\.(?:[cm]?jsx?|tsx?|json)$/

export const wholeLibrary: Rule = {
  id: 'whole-library',
  title: 'A whole library where the app imports a few of its exports',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/whole-library.md',
  check(context) {
    const findings: RuleFinding[] = []
    for (const barrel of context.graph.modules.values()) {
      const pkg = barrel.package
      if (pkg === null || !isEntry(context, barrel, pkg)) continue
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

/**
 * Whether the module is the entry of its package. An entry with another
 * name than `index` is the one module that a file with `from 'pkg'` gets
 * from the package. When the file also imports `pkg/icons`, that is unknown.
 */
function isEntry(context: RuleContext, module: Module, pkg: string): boolean {
  if (ENTRY.test(pathInPackage(module.path, pkg))) return true
  return context.dependents(module.id).some((importer) => {
    const fromPackage = importer.deps.filter(
      (id) => context.graph.modules.get(id)?.package === pkg,
    )
    return importer.package === null && fromPackage.length === 1
  })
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
  for (const statement of statementsOf(source)) {
    const target = resolve(context, barrel, statement.specifier)
    if (!target) continue
    if (statement.kind === 'export') {
      if (statement.star) {
        for (const name of declaredIn(target)) exports.set(name, target)
      }
      if (statement.namespace) exports.set(statement.namespace, target)
      for (const { as } of statement.names) exports.set(as, target)
    } else {
      for (const { as } of statement.names) locals.set(as, target)
      if (statement.namespace) locals.set(statement.namespace, target)
      if (statement.default) locals.set(statement.default, target)
    }
  }
  for (const [, name, specifier] of source.matchAll(COMMONJS_REQUIRE)) {
    const target = resolve(context, barrel, specifier as string)
    if (target) locals.set(name as string, target)
  }
  for (const [, name, local] of source.matchAll(COMMONJS_EXPORT)) {
    const target = locals.get(local as string)
    if (target) exports.set(name as string, target)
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
  for (const statement of statementsOf(source)) {
    if (statement.kind === 'export') {
      names.push(...statement.names.map((n) => n.as))
    }
  }
  return names.filter((name) => name !== 'default')
}

/**
 * The names that the app imports from the package. `null` when another
 * package imports the barrel too, because then the app can't remove it.
 * Also `null` when one import can take any name: `import * as`, a default
 * import, `require()`, `import()`, `export *`, or an import that the
 * source doesn't show, such as through an alias.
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
    if (importer.package !== null || importer.source === null) return null
    if (call.test(importer.source)) return null
    const statements = statementsOf(importer.source).filter(
      (s) => s.specifier === pkg,
    )
    if (statements.length === 0) return null
    for (const statement of statements) {
      if (statement.star || statement.namespace || statement.default) {
        return null
      }
      for (const { name } of statement.names) names.add(name)
    }
  }
  return names
}
