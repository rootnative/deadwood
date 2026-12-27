import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import type { LoadContext, Plugin } from '@docusaurus/types'

import sidebars from './sidebars.ts'

/**
 * Adds two files for AI agents to the built site:
 *
 * - `llms.txt`, a copy of `packages/deadwood/llms.txt`, which is written by
 *   hand and is also in the npm package.
 * - `llms-full.txt`, all the pages in the order of the sidebar.
 */
export function llmsPlugin({ siteDir, siteConfig }: LoadContext): Plugin {
  const docs = path.join(siteDir, '../docs')
  const site = `${siteConfig.url}${siteConfig.baseUrl}`

  return {
    name: 'llms',
    async postBuild({ outDir }) {
      copyFileSync(
        path.join(siteDir, '../packages/deadwood/llms.txt'),
        path.join(outDir, 'llms.txt'),
      )
      const header = [
        '# deadwood: all the docs',
        '',
        `> Each page of ${site}, in the order of the sidebar.`,
      ].join('\n')
      const pages = pageIds(docs).map((id) => {
        const text = readFileSync(path.join(docs, `${id}.md`), 'utf8')
        return absoluteLinks(text, id, site).trim()
      })
      writeFileSync(
        path.join(outDir, 'llms-full.txt'),
        `${[header, ...pages].join('\n\n---\n\n')}\n`,
      )
    },
  }
}

/** The id of each page, such as `rules/icon-font`, in the order of the sidebar. */
function pageIds(docs: string): string[] {
  const pagesIn = (folder: string) =>
    readdirSync(path.join(docs, folder), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.md'))
      .map((file) =>
        path.posix.join(folder, file.replaceAll('\\', '/').slice(0, -3)),
      )
      .sort()
  const idsOf = (item: unknown): string[] => {
    if (typeof item === 'string') return [item]
    if (Array.isArray(item)) return item.flatMap(idsOf)
    const { dirName, items } = item as { dirName?: string; items?: unknown }
    return dirName ? pagesIn(dirName) : idsOf(items ?? [])
  }

  const ids = idsOf(sidebars.docs)
  const missing = pagesIn('').filter((id) => !ids.includes(id))
  if (missing.length > 0) {
    throw new Error(
      `Add these pages to site/sidebars.ts: ${missing.join(', ')}`,
    )
  }
  return ids
}

/** Outside the site, a link such as `rules/icon-font.md` goes nowhere. */
function absoluteLinks(text: string, id: string, site: string): string {
  return text.replace(
    /\]\((?!https?:)([^)#]*?)(?:\.md)?(#[^)]*)?\)/g,
    (_, target: string, hash = '') => {
      const page = target ? path.posix.join(path.posix.dirname(id), target) : id
      return `](${site}${page}/${hash})`
    },
  )
}
