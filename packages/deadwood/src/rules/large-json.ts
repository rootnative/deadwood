import { readPages } from '../export/page'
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
      if (!module.path.endsWith('.json') || module.gzip <= MAX_GZIP) continue
      if (pages.length > 0 && !pagesOf.has(module.bundle)) continue
      findings.push({
        subject: module.path,
        size: { bytes: module.bytes, gzip: module.gzip },
        message: 'a JSON module that the app loads at start',
        chain: context.chain([module.id]),
        fix,
        saving: { bytes: module.bytes, gzip: module.gzip },
        data: {
          bundle: module.bundle,
          pages: (pagesOf.get(module.bundle) ?? []).sort(),
        },
      })
    }
    return findings
  },
}
