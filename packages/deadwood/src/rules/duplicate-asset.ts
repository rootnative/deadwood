import type { Asset } from '../export/types'
import type { Rule, RuleFinding } from './rule'

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 1024

export const duplicateAsset: Rule = {
  id: 'duplicate-asset',
  title: 'One file in the export two or more times, under other names',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/duplicate-asset.md',
  check(context) {
    const byHash = new Map<string, Asset[]>()
    for (const asset of context.graph.assets.values()) {
      if (asset.hash === null) continue
      const copies = byHash.get(asset.hash)
      if (copies) copies.push(asset)
      else byHash.set(asset.hash, [asset])
    }

    const findings: RuleFinding[] = []
    for (const copies of byHash.values()) {
      const [first, ...others] = copies.sort((a, b) =>
        a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
      )
      if (!first || others.length === 0) continue
      const saving = {
        bytes: others.reduce((sum, a) => sum + a.bytes, 0),
        gzip: others.reduce((sum, a) => sum + a.gzip, 0),
      }
      if (saving.gzip < MIN_SAVING) continue

      const chains = copies.map((a) => ({
        path: a.path,
        chain: context.chain(a.modules),
      }))
      findings.push({
        subject: first.path,
        size: { bytes: first.bytes, gzip: first.gzip },
        message: `the same file is also at ${others.map((a) => sourceOf(a.path)).join(', ')}`,
        chain: chains[1]?.chain ?? [],
        fix: 'Import the file from one place.',
        saving,
        removes: { modules: [], assets: others, ...saving },
        data: { copies: chains },
      })
    }
    return findings
  },
}

/**
 * The file in the project that an asset comes from:
 * `/assets/images/logo.<md5>.png` comes from `images/logo.png`.
 */
function sourceOf(path: string): string {
  return path
    .replace(/^\/assets\//, '')
    .replace(/\.[0-9a-f]{32}(?=\.[^./]+$)/, '')
}
