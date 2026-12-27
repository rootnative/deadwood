/** The bindings of `D, { A, B as C, type T }`, `* as NS` or `*`. */
export interface Clause {
  /** Named bindings: `{ A, B as C }` gives A as A, and B as C. */
  names: { name: string; as: string }[]
  star: boolean
  namespace: string | null
  default: string | null
}

/** An import or an export statement with a specifier. */
export interface Statement extends Clause {
  kind: 'import' | 'export'
  specifier: string
}

// The clause can't hold another statement: `export class A {}` then
// `export { B } from './b'`.
const STATEMENT =
  /\b(import|export)\s+(type\s+)?((?:(?!\b(?:import|export)\b)[\w\s{},*$])*?)\s*from\s*['"]([^'"]+)['"]/g

/** The statements of a module that name a module, without `import type`. */
export function statementsOf(source: string): Statement[] {
  return [...source.matchAll(STATEMENT)]
    .filter(([, , type]) => !type)
    .map(([, kind, , text, specifier]) => ({
      kind: kind as Statement['kind'],
      specifier: specifier as string,
      ...parseClause(text as string),
    }))
}

export function parseClause(text: string): Clause {
  const clause: Clause = {
    names: [],
    star: false,
    namespace: null,
    default: null,
  }
  const braces = /\{([^}]*)\}/.exec(text)
  for (const part of (braces?.[1] ?? '').split(',')) {
    const words = part.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0 || words[0] === 'type') continue
    const name = words[0] as string
    clause.names.push({ name, as: words[2] ?? name })
  }
  const rest = text.replace(/\{[^}]*\}/, '').trim()
  const namespace = /\*\s*as\s+([\w$]+)/.exec(rest)
  if (namespace) clause.namespace = namespace[1] as string
  else if (/\*/.test(rest)) clause.star = true
  const first = /^([\w$]+)\s*(?:,|$)/.exec(rest)
  if (first) clause.default = first[1] as string
  return clause
}
