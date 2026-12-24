import type { Module } from '../export/types'
import type { Rule, RuleFinding } from './rule'

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 1024

const PACKAGE_FOLDER = /\/node_modules\/((?:@[^/]+\/)?[^/]+)/g

interface Copy {
  /** The install folder, such as `node_modules/a/node_modules/b`. */
  folder: string
  /** From the name of a pnpm store folder. `null` for another install. */
  version: string | null
  modules: Module[]
  bytes: number
  gzip: number
}

export const duplicatePackage: Rule = {
  id: 'duplicate-package',
  title: 'One package in the export two or more times',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-package.md',
  check(context) {
    const byPackage = new Map<string, Map<string, Copy>>()
    for (const module of context.graph.modules.values()) {
      if (module.package === null) continue
      const folder = folderOf(module.path)
      if (folder === null) continue
      let copies = byPackage.get(module.package)
      if (!copies) byPackage.set(module.package, (copies = new Map()))
      let copy = copies.get(folder)
      if (!copy) {
        copy = {
          folder,
          version: versionOf(folder, module.package),
          modules: [],
          bytes: 0,
          gzip: 0,
        }
        copies.set(folder, copy)
      }
      copy.modules.push(module)
      copy.bytes += module.bytes
      copy.gzip += module.gzip
    }

    const findings: RuleFinding[] = []
    for (const [pkg, byFolder] of byPackage) {
      if (byFolder.size < 2) continue
      // The largest copy stays: the others go.
      const copies = [...byFolder.values()].sort(
        (a, b) => b.gzip - a.gzip || compare(a.folder, b.folder),
      )
      const [kept, ...others] = copies
      if (!kept) continue
      const gone = context.removal(
        others.flatMap((copy) => copy.modules.map((m) => m.id)),
      )
      if (gone.gzip < MIN_SAVING) continue

      const chains = copies.map((copy) =>
        context.chain(copy.modules.map((m) => m.id)),
      )
      const sameCode = others.every((copy) => isPartOf(copy, kept))
      const labels = copies.map((copy) => copy.version ?? copy.folder)
      findings.push({
        subject: pkg,
        size: {
          bytes: copies.reduce((sum, copy) => sum + copy.bytes, 0),
          gzip: copies.reduce((sum, copy) => sum + copy.gzip, 0),
        },
        message: `the export has ${copies.length} copies${sameCode ? ' of the same code' : ''}, ${listOf(labels)}`,
        chain: chains[1] ?? [],
        fix: sameCode
          ? `Install ${pkg} one time: set an override, or dedupe the lockfile.`
          : `Use one version of ${pkg}: align the versions of the packages that need it, or set an override.`,
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: {
          sameCode,
          copies: copies.map((copy, i) => ({
            folder: copy.folder,
            version: copy.version,
            modules: copy.modules.length,
            bytes: copy.bytes,
            gzip: copy.gzip,
            chain: chains[i],
          })),
        },
      })
    }
    return findings
  },
}

/** Whether the other copy has each file of this copy, with the same source. */
function isPartOf(copy: Copy, other: Copy): boolean {
  const sources = new Map(
    other.modules.map((m) => [fileIn(other, m), m.source] as const),
  )
  return copy.modules.every(
    (m) => m.source !== null && sources.get(fileIn(copy, m)) === m.source,
  )
}

/** The path of a module in its copy, such as `/lib/index.js`. */
const fileIn = (copy: Copy, module: Module) =>
  module.path.replaceAll('\\', '/').split(copy.folder).at(-1)

/** The install folder of a module: its path up to the last package name. */
function folderOf(path: string): string | null {
  const posix = path.replaceAll('\\', '/')
  const last = [...posix.matchAll(PACKAGE_FOLDER)].at(-1)
  if (!last) return null
  return posix.slice(0, last.index + last[0].length).replace(/^\//, '')
}

/**
 * The version in a pnpm store folder, such as
 * `node_modules/.pnpm/@scope+b@1.2.3(react@19.0.0)/node_modules/@scope/b`.
 * Older pnpm puts the peers after `_`. A store folder of another package
 * gives no version: the module is then in a folder that pnpm doesn't own.
 */
function versionOf(folder: string, pkg: string): string | null {
  const store = /\/\.pnpm\/([^/]+)\/node_modules\//.exec(`/${folder}`)?.[1]
  // A name has no `@` after its scope, and a version has no `_` or `(`.
  const parts = /^((?:@[^+/]+\+)?[^@/]+)@([^_(]+)/.exec(store ?? '')
  if (!parts || parts[1]?.replace('+', '/') !== pkg) return null
  return parts[2] ?? null
}

function listOf(items: string[]): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
