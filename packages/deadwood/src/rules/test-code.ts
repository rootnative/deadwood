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
    if (example) steps.push(importStep(example, imports, app))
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

interface TestImport {
  file: Module
  importer: Module
  /** The `?ctx=` module between the two, for a `require.context`. */
  list: Module | null
}

/** What to change in the app file that imports the test files. */
function importStep(
  example: TestImport,
  imports: TestImport[],
  app: ExportGraph,
): string {
  const { importer, list } = example
  const file = example.file.path.replace(/^\//, '')
  const from = importer.path.replace(/^\//, '')
  const others = 'all other test imports in the app'
  if (!list) {
    const rest = imports.length > 1 ? ` and ${others}` : ''
    return `Remove the import of ${file} from ${from}${rest}.`
  }

  const isHere = (i: TestImport) => i.list !== null && i.importer === importer
  const lists = new Set(imports.filter(isHere).map((i) => i.list))
  const hasOthers = !imports.every(isHere)
  // `app` has no test files. A lazy call also loads a helper of a package.
  const loadsAppCode = [...lists].some((l) =>
    l?.deps.some((id) => app.modules.get(id)?.package === null),
  )
  if (loadsAppCode) {
    const calls =
      lists.size === 1
        ? 'the filter of the require.context'
        : `the filters of the ${lists.size} require.context calls`
    const rest = hasOthers ? ` Remove ${others}.` : ''
    return `Change ${calls} in ${from} to leave out the test files.${rest}`
  }
  const calls =
    lists.size === 1
      ? `the require.context that loads ${file}`
      : `the ${lists.size} require.context calls that load test files`
  return `Remove ${calls} from ${from}${hasOthers ? ` and ${others}` : ''}.`
}

/**
 * Metro builds a list of files (?ctx=) for each `require.context`. The
 * router makes routes, which only a move takes out. An app file can make a
 * list of its own, and the caller is the file to edit.
 */
function findImports(context: RuleContext, files: Module[], app: ExportGraph) {
  const live = reachable(app)
  const isContext = (module: Module) => module.path.includes('?ctx=')
  const imports: TestImport[] = []
  const routes = new Set<Module>()
  for (const file of files) {
    for (const importer of context.dependents(file.id)) {
      if (!live.has(importer.id)) continue
      if (isContext(importer)) {
        const callers = context
          .dependents(importer.id)
          .filter((m) => live.has(m.id) && m.package === null && !isContext(m))
        if (callers.length === 0) routes.add(file)
        for (const caller of callers) {
          imports.push({ file, importer: caller, list: importer })
        }
      } else if (importer.package === null) {
        imports.push({ file, importer, list: null })
      }
    }
  }
  return { imports, routes: [...routes] }
}
