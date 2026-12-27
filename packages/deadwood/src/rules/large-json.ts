import { readPages } from '../export/page'
import type { Module } from '../export/types'
import type { Rule, RuleFinding } from './rule'

/** A JSON module up to this size after gzip costs little at start. */
const MAX_GZIP = 20 * 1024

export const largeJson: Rule = {
  id: 'large-json',
  title: 'A large JSON module that the app loads at start',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/large-json.md',
  check(context) {
    const { graph } = context
    // The first load runs the bundles of the script tags of a page. An
    // export with no page (iOS, Android) runs all of its bundles at start.
    const pages = readPages(graph)
    const pagesOf = new Map<string, string[]>()
    for (const page of pages) {
      for (const bundle of page.bundles) {
        pagesOf.set(bundle.file, [
          ...(pagesOf.get(bundle.file) ?? []),
          page.file,
        ])
      }
    }

    // Metro makes one bundle for iOS or Android, also for an import().
    const fix =
      graph.platform === 'web'
        ? 'Load it when the app needs it, with import() or fetch().'
        : 'Load it when the app needs it, with fetch().'
    const findings: RuleFinding[] = []
    for (const module of graph.modules.values()) {
      // The gzip size is slow to measure, and is never above the raw size.
      if (!module.path.endsWith('.json') || module.bytes <= MAX_GZIP) continue
      if (pages.length > 0 && !pagesOf.has(module.bundle)) continue
      const { gzip } = context.removal([module.id])
      if (gzip <= MAX_GZIP || isGlyphMap(module)) continue
      findings.push({
        subject: module.path,
        size: { bytes: module.bytes, gzip },
        message: 'a JSON module that the app loads at start',
        chain: context.chain([module.id]),
        fix,
        saving: { bytes: module.bytes, gzip },
        data: {
          bundle: module.bundle,
          pages: (pagesOf.get(module.bundle) ?? []).sort(),
        },
      })
    }
    return findings
  },
}

/**
 * Whether the JSON gives the code points of an icon font. The font needs it
 * at start, so the fix of this rule doesn't work for it. An icon font has its
 * glyphs in the private use areas of Unicode, with a few digits and letters.
 */
function isGlyphMap(module: Module): boolean {
  let json: unknown
  try {
    json = JSON.parse(module.source ?? '')
  } catch {
    return false
  }
  const values = Object.values(json ?? {})
  const isPrivate = (value: unknown) =>
    typeof value === 'number' &&
    ((value >= 0xe000 && value <= 0xf8ff) || value >= 0xf0000)
  return (
    values.length > 0 && values.filter(isPrivate).length > values.length * 0.9
  )
}
