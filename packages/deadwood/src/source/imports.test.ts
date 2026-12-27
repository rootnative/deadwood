import { describe, expect, it } from 'vitest'

import { statementsOf } from './imports'

const none = { names: [], star: false, namespace: null, default: null }

describe('statementsOf', () => {
  it.each([
    [`import Kit from 'kit'`, { default: 'Kit' }],
    [`import * as Kit from 'kit'`, { namespace: 'Kit' }],
    [
      `import Kit, {\n  A,\n  B as C,\n  type D\n} from "kit"`,
      {
        default: 'Kit',
        names: [
          { name: 'A', as: 'A' },
          { name: 'B', as: 'C' },
        ],
      },
    ],
  ])('reads %j', (source, clause) => {
    expect(statementsOf(source)).toEqual([
      { kind: 'import', specifier: 'kit', ...none, ...clause },
    ])
  })

  it('reads the exports, and leaves out the types', () => {
    const source = [
      `import type { T } from 'types'`,
      `export class A {}`,
      `export { default as B } from './b'`,
      `export * from './c'`,
      `export type { D } from './d'`,
    ].join('\n')

    expect(statementsOf(source)).toEqual([
      {
        ...none,
        kind: 'export',
        specifier: './b',
        names: [{ name: 'default', as: 'B' }],
      },
      { ...none, kind: 'export', specifier: './c', star: true },
    ])
  })
})
