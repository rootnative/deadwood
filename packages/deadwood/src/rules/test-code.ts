import { chainToAny, describeChain, reachable } from '../export/graph'
import type { ExportGraph, Module } from '../export/types'
import type { Rule, RuleContext } from './rule'

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 1024

const TEST_NAME = /\.(?:test|spec|stories)\.(?:[^/]+\.)?(?:[jt]sx?|[cm][jt]s)$/
const TEST_FOLDER = /(?:^|\/)__(?:tests|mocks)__\//

export const testCode: Rule = {
  id: 'test-code',
  title: 'A test file that the app ships',
  docs: 'https://rootnative.org/deadwood/rules/test-code/',
  check(context) {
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

    // A test can give a shorter path to a file that the app also imports.
    const modules = new Map(context.graph.modules)
    for (const module of gone.modules) modules.delete(module.id)
    const app = { ...context.graph, modules }
    const shipped = files.filter((file) => !modules.has(file.id))
    const { imports, routes } = findImports(context, shipped, app)
    const example = imports[0]
    const route = routes[0]

    // Without an editable import, stop at the first test the router loads.
    // Add back only the targets so the chain can't go through another test.
    const targets = example ? [example.importer] : route ? routes : shipped
    if (!example) {
      for (const target of targets) modules.set(target.id, target)
    }
    const path = chainToAny(
      app,
      targets.map((m) => m.id),
    )
    if (!path) return []
    const file = example?.file ?? targets.find((m) => m.id === path.at(-1))
    if (!file) return []
    const chain = describeChain(app, path)

    const steps: string[] = []
    if (example) {
      const rest =
        imports.length > 1 ? ' and all other test imports in the app' : ''
      steps.push(
        `Remove the import of ${file.path.replace(/^\//, '')} from ${chain.at(-1)}${rest}.`,
      )
    }
    if (routes.length > 1) {
      steps.push('Move the test files out of the app folder.')
    } else if (route) {
      const name = example ? route.path.replace(/^\//, '') : 'it'
      steps.push(`Move ${name} out of the app folder.`)
    }

    return [
      {
        subject: file.path,
        size: {
          bytes: shipped.reduce((sum, m) => sum + m.bytes, 0),
          gzip: shipped.reduce((sum, m) => sum + m.gzip, 0),
        },
        message:
          shipped.length === 1
            ? 'a test file in the app'
            : `one of ${shipped.length} test files in the app`,
        chain,
        fix: steps.join(' ') || 'Keep test files out of the app.',
        saving: { bytes: gone.bytes, gzip: gone.gzip },
        removes: gone,
        data: { files: shipped.map((m) => m.path).sort() },
      },
    ]
  },
}

/** Metro builds the list of routes (?ctx=). Only app imports can be edited. */
function findImports(context: RuleContext, files: Module[], app: ExportGraph) {
  const live = reachable(app)
  const imports = []
  const routes = new Set<Module>()
  for (const file of files) {
    for (const importer of context.dependents(file.id)) {
      if (!live.has(importer.id)) continue
      if (importer.path.includes('?ctx=')) routes.add(file)
      else if (importer.package === null) imports.push({ file, importer })
    }
  }
  return { imports, routes: [...routes] }
}
