import { describe, expect, it } from 'vitest'

import { parseSize } from './size'

describe('parseSize', () => {
  it.each([
    ['900kb', 921_600],
    ['900KB', 921_600],
    ['900 kb', 921_600],
    [' 1.5mb ', 1_572_864],
    ['2MB', 2_097_152],
    ['512b', 512],
    ['0.5kb', 512],
  ])('reads %j as %d bytes', (text, bytes) => {
    expect(parseSize(text)).toBe(bytes)
  })

  it.each(['900', 'kb', '900k', '900gb', '-5kb', '0kb', '1,5mb', '1e3kb', ''])(
    'gives null for %j',
    (text) => {
      expect(parseSize(text)).toBeNull()
    },
  )
})
