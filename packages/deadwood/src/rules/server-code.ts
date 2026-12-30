import type { Rule, RuleFinding } from './rule'

const MIN_SAVING = 1024

export const serverCode: Rule = {
  id: 'server-code',
  title: 'The React server renderer in the browser',
  docs: 'https://rootnative.org/deadwood/rules/server-code/',
  check(context) {
    if (context.graph.platform !== 'web') return []

    const findings: RuleFinding[] = []
    for (const server of context.modulesOf('react-dom')) {
      if (!server.path.endsWith('/node_modules/react-dom/server.browser.js'))
        continue
      const importers = context.dependents(server.id)
      // Moving the app's imports cannot remove a library's import or an entry root.
      if (importers.length === 0 || importers.some((m) => m.package !== null))
        continue
      if (context.graph.roots.includes(server.id)) continue

      const gone = context.removal([server.id])
      if (gone.gzip < MIN_SAVING) continue
      findings.push({
        subject: 'react-dom/server',
        size: { bytes: gone.bytes, gzip: gone.gzip },
        message: 'the browser loads the server renderer of React',
        chain: context.chain([server.id]),
        fix: 'Make the HTML in an API route or at build time.',
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: {
          importers: [
            ...new Set(importers.map((m) => m.path.replace(/^\//, ''))),
          ].sort(),
        },
      })
    }
    return findings
  },
}
