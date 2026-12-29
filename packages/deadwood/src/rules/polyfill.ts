import type { Module } from '../export/types'
import type { Rule, RuleFinding } from './rule'

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 1024

const MDN = 'https://developer.mozilla.org/en-US/docs/Web'
const JS = `${MDN}/JavaScript/Reference/Global_Objects`
const HERMES = 'https://github.com/facebook/hermes/blob/main/doc/Features.md'

/** A package that adds a feature, and where the feature is built in. */
export interface Polyfill {
  packages: string[]
  feature: string
  /** All current browsers have the feature: MDN gives it as widely available. */
  web: boolean
  /** Hermes has the feature: its list of features names it. */
  native: boolean
  /** The page that says where the feature is built in. */
  reference: string
}

// Hermes targets ES2015. Its list of features names the built-ins of ES2015,
// but not those of later versions, so only these rows are true on iOS and
// Android. `core-js` and `regenerator-runtime` aren't here: some of their
// parts add features that a platform doesn't have, or that compiled code
// calls.
export const POLYFILLS: readonly Polyfill[] = [
  {
    packages: ['promise', 'es6-promise', 'promise-polyfill'],
    feature: 'Promise',
    web: true,
    native: true,
    reference: `${JS}/Promise`,
  },
  {
    packages: ['object-assign', 'object.assign'],
    feature: 'Object.assign',
    web: true,
    native: true,
    reference: `${JS}/Object/assign`,
  },
  {
    packages: ['es6-symbol'],
    feature: 'Symbol',
    web: true,
    native: true,
    reference: HERMES,
  },
  {
    packages: ['es6-map'],
    feature: 'Map',
    web: true,
    native: true,
    reference: HERMES,
  },
  {
    packages: ['es6-set'],
    feature: 'Set',
    web: true,
    native: true,
    reference: HERMES,
  },
  {
    packages: ['whatwg-fetch', 'unfetch'],
    feature: 'fetch',
    web: true,
    native: false,
    reference: `${MDN}/API/Window/fetch`,
  },
  {
    packages: ['abort-controller', 'abortcontroller-polyfill'],
    feature: 'AbortController',
    web: true,
    native: false,
    reference: `${MDN}/API/AbortController`,
  },
  {
    packages: ['fast-text-encoding', 'text-encoding'],
    feature: 'TextEncoder and TextDecoder',
    web: true,
    native: false,
    reference: `${MDN}/API/TextEncoder`,
  },
  {
    packages: ['url-search-params-polyfill', '@ungap/url-search-params'],
    feature: 'URLSearchParams',
    web: true,
    native: false,
    reference: `${MDN}/API/URLSearchParams`,
  },
  {
    packages: ['react-native-url-polyfill', 'url-polyfill'],
    feature: 'URL',
    web: true,
    native: false,
    reference: `${MDN}/API/URL`,
  },
  {
    packages: ['intl'],
    feature: 'Intl',
    web: true,
    native: false,
    reference: `${JS}/Intl`,
  },
  {
    packages: ['@formatjs/intl-pluralrules'],
    feature: 'Intl.PluralRules',
    web: true,
    native: false,
    reference: `${JS}/Intl/PluralRules`,
  },
  {
    packages: ['@formatjs/intl-relativetimeformat'],
    feature: 'Intl.RelativeTimeFormat',
    web: true,
    native: false,
    reference: `${JS}/Intl/RelativeTimeFormat`,
  },
  {
    packages: ['@formatjs/intl-listformat'],
    feature: 'Intl.ListFormat',
    web: true,
    native: false,
    reference: `${JS}/Intl/ListFormat`,
  },
  {
    packages: ['@formatjs/intl-displaynames'],
    feature: 'Intl.DisplayNames',
    web: true,
    native: false,
    reference: `${JS}/Intl/DisplayNames`,
  },
  {
    packages: ['@formatjs/intl-locale'],
    feature: 'Intl.Locale',
    web: true,
    native: false,
    reference: `${JS}/Intl/Locale`,
  },
  {
    packages: ['@formatjs/intl-getcanonicallocales'],
    feature: 'Intl.getCanonicalLocales',
    web: true,
    native: false,
    reference: `${JS}/Intl/getCanonicalLocales`,
  },
  {
    packages: ['raf'],
    feature: 'requestAnimationFrame',
    web: true,
    native: false,
    reference: `${MDN}/API/Window/requestAnimationFrame`,
  },
  {
    packages: ['array-includes'],
    feature: 'Array.prototype.includes',
    web: true,
    native: false,
    reference: `${JS}/Array/includes`,
  },
  {
    packages: ['array.prototype.flat'],
    feature: 'Array.prototype.flat',
    web: true,
    native: false,
    reference: `${JS}/Array/flat`,
  },
  {
    packages: ['array.prototype.flatmap'],
    feature: 'Array.prototype.flatMap',
    web: true,
    native: false,
    reference: `${JS}/Array/flatMap`,
  },
  {
    packages: ['object.entries'],
    feature: 'Object.entries',
    web: true,
    native: false,
    reference: `${JS}/Object/entries`,
  },
  {
    packages: ['object.values'],
    feature: 'Object.values',
    web: true,
    native: false,
    reference: `${JS}/Object/values`,
  },
  {
    packages: ['string.prototype.padstart'],
    feature: 'String.prototype.padStart',
    web: true,
    native: false,
    reference: `${JS}/String/padStart`,
  },
  {
    packages: ['string.prototype.padend'],
    feature: 'String.prototype.padEnd',
    web: true,
    native: false,
    reference: `${JS}/String/padEnd`,
  },
]

export const polyfill: Rule = {
  id: 'polyfill',
  title: 'A polyfill of a feature that the platform has',
  docs: 'https://rootnative.org/deadwood/rules/polyfill/',
  check(context) {
    const web = context.graph.platform === 'web'
    const findings: RuleFinding[] = []
    for (const row of POLYFILLS) {
      if (!(web ? row.web : row.native)) continue
      for (const pkg of row.packages) {
        const modules = context.modulesOf(pkg)
        if (modules.length === 0) continue
        const importers = importersOf(context.dependents, modules, pkg)
        // When React Native or Expo imports it too, it stays in the export.
        if (importers.length === 0 || importers.some(isPlatform)) continue
        const gone = context.removal(modules.map((m) => m.id))
        if (gone.gzip < MIN_SAVING) continue

        const fromApp = importers.some((m) => m.package === null)
        const has = web
          ? `all current browsers have ${row.feature}`
          : `Hermes has ${row.feature}`
        findings.push({
          subject: pkg,
          size: {
            bytes: modules.reduce((sum, m) => sum + m.bytes, 0),
            gzip: modules.reduce((sum, m) => sum + m.gzip, 0),
          },
          message: `a polyfill of ${row.feature}`,
          chain: context.chain(modules.map((m) => m.id)),
          fix: !fromApp
            ? `Update the package that imports ${pkg}, or ask it to drop ${pkg}: ${has}.`
            : web && !row.native
              ? `Remove the import of ${pkg} from the web build: ${has}. If iOS or Android need it, import it in a .native.js file.`
              : `Remove the import of ${pkg}: ${has}.`,
          saving: { bytes: gone.bytes, gzip: gone.gzip },
          removes: gone,
          data: {
            feature: row.feature,
            reference: row.reference,
            importers: [
              ...new Set(importers.map((m) => m.package ?? 'app')),
            ].sort(),
          },
        })
      }
    }
    return findings
  },
}

/** The modules outside the package that import a module of it. */
function importersOf(
  dependents: (id: number) => Module[],
  modules: Module[],
  pkg: string,
): Module[] {
  const found = new Map<number, Module>()
  for (const module of modules) {
    for (const importer of dependents(module.id)) {
      if (importer.package !== pkg) found.set(importer.id, importer)
    }
  }
  return [...found.values()]
}

/** React Native, React Native for Web and Expo: the app can't change their imports. */
function isPlatform(module: Module): boolean {
  const pkg = module.package ?? ''
  return (
    pkg === 'react-native' ||
    pkg === 'react-native-web' ||
    pkg === 'expo' ||
    pkg.startsWith('@react-native/') ||
    pkg.startsWith('expo-') ||
    pkg.startsWith('@expo/')
  )
}
