import type { Module } from '../export/types'
import { grouped } from '../report/text'
import type { Rule, RuleFinding } from './rule'

/** Fewer locales cost little. */
const MIN_LOCALES = 5

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 10 * 1024

const LOCALE_FOLDERS = new Set([
  'locale',
  'locales',
  'locale-data',
  'langs',
  'i18n',
])

// A locale code: `de`, `pt-BR`, `zh_CN`, `sr-Latn`. Not `index` or `_lib`.
const CODE = /^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i
// Build folders in a locale folder that look like a code. `es` is Spanish.
const NOT_CODES = new Set(['esm', 'cjs', 'lib', 'src', 'umd', 'min'])

const STRING = /(['"`])([^'"`\n]{2,80})\1/g
const NAMED_IMPORT =
  /\bimport\s*(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g

interface Unit {
  code: string
  modules: Module[]
  gzip: number
}

export const localeData: Rule = {
  id: 'locale-data',
  title: 'The locales of a library that the app doesn’t use',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/locale-data.md',
  check(context) {
    // Each locale folder of a package, and in it each locale: a file
    // (`locale/de.js`) or a folder (`locale/de/index.js`, `locale/de/_lib/…`).
    const folders = new Map<string, { pkg: string; units: Map<string, Unit> }>()
    for (const module of context.graph.modules.values()) {
      if (module.package === null) continue
      const place = localeOf(module.path, module.package)
      if (!place) continue
      let folder = folders.get(place.folder)
      if (!folder) {
        folder = { pkg: module.package, units: new Map() }
        folders.set(place.folder, folder)
      }
      let unit = folder.units.get(place.code)
      if (!unit) {
        unit = { code: place.code, modules: [], gzip: 0 }
        folder.units.set(place.code, unit)
      }
      unit.modules.push(module)
      unit.gzip += module.gzip
    }
    if (folders.size === 0) return []

    const named = namedInAppCode(context.modulesOf(null))
    const findings: RuleFinding[] = []
    for (const [path, { pkg, units }] of folders) {
      if (units.size < MIN_LOCALES) continue
      const all = [...units.values()].sort((a, b) => compare(a.code, b.code))
      const used = all.filter((unit) => named.has(normal(unit.code)))
      // With no locale in the code, the app needs at least one: the largest.
      const kept =
        used.length > 0
          ? used
          : all
              .slice()
              .sort((a, b) => b.gzip - a.gzip)
              .slice(0, 1)
      const dropped = all.filter((unit) => !kept.includes(unit))
      const cut = dropped.flatMap((unit) => unit.modules.map((m) => m.id))
      const gone = context.removal(cut)
      if (gone.gzip < MIN_SAVING) continue

      const usedCodes = used.map((unit) => unit.code)
      const modules = all.flatMap((unit) => unit.modules)
      findings.push({
        subject: `${pkg}/${path.slice(path.lastIndexOf(`/node_modules/${pkg}/`) + `/node_modules/${pkg}/`.length)}`,
        size: {
          bytes: modules.reduce((sum, m) => sum + m.bytes, 0),
          gzip: modules.reduce((sum, m) => sum + m.gzip, 0),
        },
        message:
          used.length > 0
            ? `the export has ${grouped(all.length)} locales, and the app code names ${grouped(used.length)}: ${usedCodes.join(', ')}`
            : `the export has ${grouped(all.length)} locales, and the app code names none`,
        chain: context.chain(cut),
        fix:
          used.length > 0
            ? `Import only the locales that the app uses: ${usedCodes.join(', ')}.`
            : 'Import only the locales that the app uses.',
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: {
          folder: path,
          locales: all.map((unit) => unit.code),
          used: usedCodes,
          kept: kept.map((unit) => unit.code),
        },
      })
    }
    return findings
  },
}

/**
 * The locale folder of a module and its locale code, or `null`:
 * `/node_modules/date-fns/locale/de/_lib/match.js` is in the folder
 * `/node_modules/date-fns/locale`, with the code `de`. The code is the
 * first part after the locale folder that is a code:
 * `/node_modules/intl/locale-data/jsonp/de.js` has the code `de`.
 */
function localeOf(
  path: string,
  pkg: string,
): { folder: string; code: string } | null {
  const posix = path.replaceAll('\\', '/')
  const root = `/node_modules/${pkg}/`
  const start = posix.lastIndexOf(root)
  if (start < 0) return null
  const parts = posix.slice(start + root.length).split('/')
  const at = parts.findIndex((part) => LOCALE_FOLDERS.has(part))
  if (at < 0) return null
  for (let i = at + 1; i < parts.length; i++) {
    const code = (parts[i] as string).replace(/\.[^.]+$/, '')
    if (!CODE.test(code) || NOT_CODES.has(code)) continue
    const folder =
      posix.slice(0, start + root.length) + parts.slice(0, i).join('/')
    return { folder, code }
  }
  return null
}

/**
 * The locale names in app code, in a normal form: each string (`'pt-BR'`),
 * the last part of a path (`'dayjs/locale/de'`), and each named import
 * from a locale folder (`import { enGB } from 'date-fns/locale'`).
 */
function namedInAppCode(modules: Module[]): Set<string> {
  const names = new Set<string>()
  for (const module of modules) {
    const source = module.source ?? ''
    for (const [, , text] of source.matchAll(STRING)) {
      const last = (text as string).split('/').pop() as string
      if (CODE.test(last)) names.add(normal(last))
    }
    for (const [, list, specifier] of source.matchAll(NAMED_IMPORT)) {
      const parts = (specifier as string).split('/')
      if (!parts.some((part) => LOCALE_FOLDERS.has(part))) continue
      for (const entry of (list as string).split(',')) {
        const name = entry.trim().split(/\s+/)[0]
        if (name && name !== 'type') names.add(normal(name))
      }
    }
  }
  return names
}

/** `en-GB`, `en_GB` and `enGB` are one locale. */
const normal = (code: string) => code.replace(/[-_]/g, '').toLowerCase()

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
