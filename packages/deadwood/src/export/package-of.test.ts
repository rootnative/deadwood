import { describe, expect, it } from 'vitest'

import { packageOf } from './package-of'

describe('packageOf', () => {
  it.each([
    ['/node_modules/react/index.js', 'react'],
    ['/node_modules/@scope/pkg/lib/a.js', '@scope/pkg'],
    ['/node_modules/a/node_modules/b/index.js', 'b'],
    ['/node_modules/a/node_modules/@scope/b/index.js', '@scope/b'],
    ['/node_modules/.pnpm/b@1.2.3/node_modules/b/dist/x.js', 'b'],
    ['C:\\work\\app\\node_modules\\react\\index.js', 'react'],
    ['/Users/me/app/node_modules/react/index.js', 'react'],
  ])('gives the package of %s', (path, name) => {
    expect(packageOf(path)).toBe(name)
  })

  it.each([
    '/app/index.tsx',
    '/src/node_modules-like/file.ts',
    '/app?ctx=fbaa434bf5a5775a86ca2284e463f96cbbb333f9',
  ])('gives null for the app file %s', (path) => {
    expect(packageOf(path)).toBeNull()
  })
})
