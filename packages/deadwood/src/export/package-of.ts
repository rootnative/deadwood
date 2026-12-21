/**
 * The npm package of a module, from its path in the source map: the name
 * after the last `node_modules`, so a nested copy and the pnpm store give
 * the package itself. `null` for app code.
 */
export function packageOf(path: string): string | null {
  const posix = path.replaceAll('\\', '/')
  const matches = [...posix.matchAll(/\/node_modules\/((?:@[^/]+\/)?[^/]+)/g)]
  return matches.at(-1)?.[1] ?? null
}
