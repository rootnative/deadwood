import type { Module } from '../export/types'
import { grouped } from '../report/text'
import type { Rule, RuleContext, RuleFinding } from './rule'

const FONT = /\.(?:ttf|otf|woff2?)$/i

/** A JSON import with fewer pairs is not the glyph map of an icon font. */
const MIN_GLYPHS = 50

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 10 * 1024

// What the fix adds for each icon: one SVG path. The mean path of a Material
// Design icon is 314 bytes, plus about 50 bytes of SVG around it. Path data
// gzips to about half.
const SVG_BYTES = 364
const SVG_GZIP = 182

// An icon position: the value of a prop or a key with "icon" in its name
// (`icon=`, `leadingIcon=`, `icon:`, `closeIcon ?? 'close'`), or `name=` and
// `source=` on a component whose name ends in icon or icons
// (`<Ionicons name="home" />`). A search of all strings finds too many words
// that are also glyph names. The value is in a lookahead: a match that takes
// the rest of the line hides the next position on that line.
const POSITION =
  /\b\w*[iI]con\w*\s*(?:=|:|\?\?)\s*\{?(?=([^\n]{0,160}))|<\w*[Ii]cons?\b[^>]*?\b(?:name|source)=\{?(?=([^\n]{0,160}))/g
// The value ends at the end of an expression, a tag or at the next prop.
const VALUE_END = /[}>]|\b\w+=/
const STRING = /(['"`])([\w-]+)\1/g
const GLYPH = /"([^"\\]+)"\s*:\s*\d+/g

export const iconFont: Rule = {
  id: 'icon-font',
  title: 'An icon font where the app draws a few of the glyphs',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/icon-font.md',
  check(context) {
    const library =
      context.graph.platform === 'web' ? '' : ' with react-native-svg'
    const findings: RuleFinding[] = []
    for (const asset of context.graph.assets.values()) {
      if (!FONT.test(asset.path)) continue
      for (const assetModule of asset.modules) {
        for (const set of context.dependents(assetModule)) {
          const glyphs = glyphMapOf(context, set)
          if (!glyphs) continue

          const inApp = namesIn(context.modulesOf(null), glyphs)
          const fromPackages: Record<string, string[]> = {}
          for (const pkg of packagesThatImport(context, set)) {
            const names = namesIn(context.modulesOf(pkg), glyphs)
            const only = [...names].filter((name) => !inApp.has(name))
            if (only.length > 0) fromPackages[pkg] = only.sort()
          }
          const names = new Set([
            ...inApp,
            ...Object.values(fromPackages).flat(),
          ])
          if (names.size === 0) continue

          // The cut is the set, not its package: a package can have many sets.
          const gone = context.removal([set.id])
          const saving = {
            bytes: gone.bytes - names.size * SVG_BYTES,
            gzip: gone.gzip - names.size * SVG_GZIP,
          }
          if (saving.gzip < MIN_SAVING) continue

          findings.push({
            subject: asset.path,
            size: { bytes: asset.bytes, gzip: asset.gzip },
            message: `the app draws ${grouped(names.size)} of ${grouped(glyphs.size)} glyphs`,
            chain: context.chain([set.id]),
            fix:
              names.size === 1
                ? `Draw the icon as an SVG path${library}.`
                : `Draw the ${grouped(names.size)} icons as SVG paths${library}.`,
            saving,
            removes: gone,
            data: {
              glyphs: glyphs.size,
              names: [...names].sort(),
              fromPackages,
            },
          })
        }
      }
    }
    return findings
  },
}

/** The glyph names of the set: a JSON import of names and code points. */
function glyphMapOf(context: RuleContext, set: Module): Set<string> | null {
  for (const id of set.deps) {
    const module = context.graph.modules.get(id)
    if (!module?.path.endsWith('.json')) continue
    const text = module.source ?? module.code
    const names = new Set([...text.matchAll(GLYPH)].map((m) => m[1] as string))
    if (names.size >= MIN_GLYPHS) return names
  }
  return null
}

/**
 * The packages that import the package of the set. A library can draw an
 * icon of its own, such as `close` on a button that clears a field.
 */
function packagesThatImport(context: RuleContext, set: Module): string[] {
  const found = new Set<string>()
  for (const module of context.modulesOf(set.package)) {
    for (const importer of context.dependents(module.id)) {
      if (importer.package !== null && importer.package !== set.package) {
        found.add(importer.package)
      }
    }
  }
  return [...found].sort()
}

/** The glyph names in icon positions of the source of the modules. */
function namesIn(modules: Module[], glyphs: Set<string>): Set<string> {
  const found = new Set<string>()
  for (const module of modules) {
    for (const at of (module.source ?? '').matchAll(POSITION)) {
      const value = (at[1] ?? at[2] ?? '').split(VALUE_END)[0] ?? ''
      for (const [, , name] of value.matchAll(STRING)) {
        if (name && glyphs.has(name)) found.add(name)
      }
    }
  }
  return found
}
