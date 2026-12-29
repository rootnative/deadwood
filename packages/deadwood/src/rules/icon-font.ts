import type { Asset, Module } from '../export/types'
import { grouped } from '../report/text'
import { statementsOf } from '../source/imports'
import { stringsOfTable, stringsOfValue } from '../source/strings'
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
// (`icon=`, `leadingIcon=`, `icon:`, `closeIcon ?? 'close'`,
// `ICONS[id] ?? 'close'`). A search of all strings finds too many words that
// are also glyph names.
const POSITION =
  /\b(\w*(?:[iI]con|ICON)\w*)(?:\[[^\]\n]*\])?\s*(?:=(?![=>])|:|\?\?)\s*\{?/g
// The look of an icon, not its name: `iconStyle="solid"`. "solid" is a glyph.
const LOOK =
  /(?:styles?|colou?r|size|position|placement|align|shape|variant|family)$/i
// The `name` or the `source` of a component. The props before it can have a
// function (`=>`), but no other element.
const COMPONENT = /<([A-Z][\w.]*)\b(?:[^<>]|=>)*?\b(?:name|source)=\{?/g

// A table of icons: an object or an array in a variable whose name ends in
// "icon" or "icons", or says what the icons are for (`iconMap`, `iconByType`).
// Not each name with "icon" in it: the words of `iconButtonStyles`, such as
// `wrap`, can be glyph names too.
const TABLE =
  /\b(?:const|let|var)\s+(\w+)\s*(?::[^=]*)?=\s*(?:Object\.freeze\(\s*)?(?=[{[])/g
const TABLE_NAME = /icons?(?:_?(?:map|names?|(?:by|for)_?\w+))?$/i
const GLYPH = /"([^"\\]+)"\s*:\s*\d+/g

/** A family of icons, such as Ionicons or FontAwesome6. */
interface IconSet {
  /** The package of the set, or `null` when the app makes the set itself. */
  package: string | null
  /** The modules that make the icons from the glyph maps. */
  modules: Module[]
  /** A set with styles (solid, regular, brands) has a font for each style. */
  fonts: Asset[]
  glyphs: Set<string>
}

export const iconFont: Rule = {
  id: 'icon-font',
  title: 'An icon font where the app draws a few of the glyphs',
  docs: 'https://rootnative.org/deadwood/rules/icon-font/',
  check(context) {
    const library =
      context.graph.platform === 'web' ? '' : ' with react-native-svg'
    const sets = iconSets(context)
    const findings: RuleFinding[] = []
    for (const set of sets) {
      const inApp = namesIn(context.modulesOf(null), set, sets)
      const glyphsByPackage: Record<string, string[]> = {}
      for (const pkg of packagesThatImport(context, set)) {
        const names = namesIn(context.modulesOf(pkg), set, sets)
        const only = [...names].filter((name) => !inApp.has(name))
        if (only.length > 0) glyphsByPackage[pkg] = only.sort()
      }
      const names = new Set([
        ...inApp,
        ...Object.values(glyphsByPackage).flat(),
      ])
      if (names.size === 0) continue

      // The cut is the set, not its package: a package can have many sets.
      const ids = set.modules.map((m) => m.id)
      const gone = context.removal(ids)
      const saving = {
        bytes: gone.bytes - names.size * SVG_BYTES,
        gzip: gone.gzip - names.size * SVG_GZIP,
      }
      if (saving.gzip < MIN_SAVING) continue

      const [largest] = set.fonts
      const inFonts =
        set.fonts.length > 1 ? ` in ${grouped(set.fonts.length)} fonts` : ''
      findings.push({
        subject: (largest as Asset).path,
        size: {
          bytes: set.fonts.reduce((sum, font) => sum + font.bytes, 0),
          gzip: set.fonts.reduce((sum, font) => sum + font.gzip, 0),
        },
        message: `the app draws ${grouped(names.size)} of ${grouped(set.glyphs.size)} glyphs${inFonts}`,
        chain: context.chain(set.fonts.flatMap((font) => font.modules)),
        fix:
          names.size === 1
            ? `Draw the icon as an SVG path${library}.`
            : `Draw the ${grouped(names.size)} icons as SVG paths${library}.`,
        saving,
        removes: gone,
        data: {
          glyphCount: set.glyphs.size,
          usedGlyphs: [...names].sort(),
          glyphsByPackage,
          fonts: set.fonts.map((font) => font.path),
        },
      })
    }
    return findings
  },
}

/**
 * The icon sets of the export: the modules that import a font and a glyph
 * map. A module of the same package that imports the same glyph maps with no
 * font belongs to the set too: a package can have an entry for an app that has
 * the font in its native code.
 */
function iconSets(context: RuleContext): IconSet[] {
  const sets = new Map<string, IconSet>()
  const mapsOf = new Map<Module, Module[]>()
  const glyphMaps = (module: Module) => {
    const known = mapsOf.get(module)
    if (known) return known
    const maps = glyphMapsOf(context, module)
    mapsOf.set(module, maps)
    return maps
  }
  const keyOf = (module: Module) =>
    glyphMaps(module)
      .map((map) => map.id)
      .join()

  for (const font of context.graph.assets.values()) {
    if (!FONT.test(font.path)) continue
    for (const module of font.modules.flatMap((id) => context.dependents(id))) {
      const maps = glyphMaps(module)
      const [map] = maps
      if (!map) continue
      const key = keyOf(module)
      let set = sets.get(key)
      if (!set) {
        const twins = context
          .dependents(map.id)
          .filter((m) => m.package === module.package && keyOf(m) === key)
        set = {
          package: module.package,
          modules: module.package === null ? [module] : twins,
          fonts: [],
          glyphs: new Set(maps.flatMap(glyphsOf)),
        }
        sets.set(key, set)
      }
      if (!set.modules.includes(module)) set.modules.push(module)
      if (!set.fonts.includes(font)) set.fonts.push(font)
    }
  }
  for (const set of sets.values()) {
    set.fonts.sort((a, b) => b.gzip - a.gzip || (a.path < b.path ? -1 : 1))
  }
  return [...sets.values()]
}

/** The JSON imports of names and code points, by id. */
function glyphMapsOf(context: RuleContext, module: Module): Module[] {
  return [...new Set(module.deps)]
    .map((id) => context.graph.modules.get(id))
    .filter((dep) => dep !== undefined)
    .filter(
      (dep) => dep.path.endsWith('.json') && glyphsOf(dep).length >= MIN_GLYPHS,
    )
    .sort((a, b) => a.id - b.id)
}

function glyphsOf(map: Module): string[] {
  const text = map.source ?? map.code
  return [...text.matchAll(GLYPH)].map((m) => m[1] as string)
}

/**
 * The packages that import the package of the set. A library can draw an
 * icon of its own, such as `close` on a button that clears a field.
 */
function packagesThatImport(context: RuleContext, set: IconSet): string[] {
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

/** The glyph names of the set in the source of the modules. */
function namesIn(modules: Module[], set: IconSet, sets: IconSet[]) {
  const found = new Set<string>()
  const add = (names: string[]) => {
    for (const name of names) if (set.glyphs.has(name)) found.add(name)
  }
  for (const module of modules) {
    const source = module.source ?? ''
    const tables = [...source.matchAll(TABLE)].filter((table) =>
      TABLE_NAME.test(table[1] ?? ''),
    )
    for (const table of tables) add(stringsOfTable(source.slice(end(table))))
    for (const at of source.matchAll(POSITION)) {
      if (LOOK.test(at[1] ?? '')) continue
      // The name of a table is a position too, but it counts the keys.
      if (tables.some((t) => at.index >= t.index && at.index < end(t))) continue
      add(stringsOfValue(source.slice(end(at))))
    }
    const imported = importedIcons(source, sets)
    for (const at of source.matchAll(COMPONENT)) {
      if (drawsSet(at[1] ?? '', imported, set, sets)) {
        add(stringsOfValue(source.slice(end(at))))
      }
    }
  }
  return found
}

interface ImportedIcon {
  package: string
  /** The name in the package: an export, or the file of a default import. */
  name: string
}

/** The components that the source imports from the package of a set, by their name in the source. */
function importedIcons(
  source: string,
  sets: IconSet[],
): Map<string, ImportedIcon> {
  const icons = new Map<string, ImportedIcon>()
  for (const statement of statementsOf(source)) {
    const { specifier } = statement
    const pkg = sets
      .map((set) => set.package)
      .find((name) => name !== null && `${specifier}/`.startsWith(`${name}/`))
    if (!pkg) continue
    if (statement.default) {
      icons.set(statement.default, { package: pkg, name: fileName(specifier) })
    }
    for (const { name, as } of statement.names) {
      icons.set(as, { package: pkg, name })
    }
  }
  return icons
}

/**
 * Whether a component draws the icons of the set. `Feather` draws the set
 * that a file `Feather.js` makes, also when a file of the app exports it
 * again. A component of the app, such as `TabBarIcon`, can draw each set.
 */
function drawsSet(
  component: string,
  imported: Map<string, ImportedIcon>,
  set: IconSet,
  sets: IconSet[],
): boolean {
  const icon = imported.get(component)
  const name = icon?.name ?? component
  const owner = sets.find(
    (s) =>
      (!icon || s.package === icon.package) &&
      s.modules.some((m) => fileName(m.path) === name),
  )
  if (owner) return owner === set
  if (icon) return icon.package === set.package
  return /[Ii]cons?$/.test(component)
}

const fileName = (path: string) =>
  (path.split(/[\\/]/).pop() ?? '').replace(/\.\w+$/, '')

const end = (match: RegExpExecArray) => match.index + match[0].length
