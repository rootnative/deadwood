import type { Module } from '../export/types'
import type { Rule, RuleContext } from './rule'

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 1024

const TEST_NAME = /\.(?:test|spec|stories)\.[^/]+$/
const TEST_FOLDER = /(?:^|\/)__(?:tests|mocks)__\//

export const testCode: Rule = {
  id: 'test-code',
  title: 'A test file that the app ships',
  docs: 'https://rootnative.org/deadwood/rules/test-code/',
  check(context) {
    if (context.graph.platform !== 'web') return []
    const files = context.modulesOf(null).filter((file) => {
      const path = file.path.replaceAll('\\', '/')
      return (
        !path.includes('?ctx=') &&
        (TEST_NAME.test(path) || TEST_FOLDER.test(path))
      )
    })
    if (files.length === 0) return []

    // Two tests can share a fixture that stays until both imports go.
    const gone = context.removal(files.map((file) => file.id))
    if (gone.gzip < MIN_SAVING) return []

    const removed = new Set(gone.modules.map((m) => m.id))
    const shipped = files.filter((file) => removed.has(file.id))
    const example = appImport(context, shipped, removed)
    const file = example?.file ?? shipped[0]
    if (!file) return []
    const from = example?.chain.at(-1)
    const path = file.path.replace(/^\//, '')

    return [
      {
        subject: file.path,
        size: {
          bytes: shipped.reduce((sum, m) => sum + m.bytes, 0),
          gzip: shipped.reduce((sum, m) => sum + m.gzip, 0),
        },
        message:
          shipped.length === 1
            ? 'a test file in the web build'
            : `one of ${shipped.length} test files in the web build`,
        chain: example?.chain ?? context.chain([file.id]),
        fix: !from
          ? 'Keep test files out of the web build.'
          : shipped.length === 1
            ? `Remove the import of ${path} from ${from}.`
            : `Remove the import of ${path} from ${from} and all other test imports in the web build.`,
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: { files: shipped.map((m) => m.path).sort() },
      },
    ]
  },
}

/** Show an import the user can edit. Metro makes the list of routes (?ctx=). */
function appImport(
  context: RuleContext,
  files: Module[],
  removed: Set<number>,
) {
  for (const file of files) {
    for (const importer of context.dependents(file.id)) {
      if (
        importer.package !== null ||
        removed.has(importer.id) ||
        importer.path.includes('?ctx=')
      ) {
        continue
      }
      const chain = context.chain([importer.id])
      if (chain.length > 0) return { file, chain }
    }
  }
}
