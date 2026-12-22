import { describe, expect, it } from 'vitest'

import { avif, gif, jpeg, png, webp } from '../testing/images'
import { noiseBytes } from '../testing/write-export'
import { imageSize } from './image-size'

const withTail = (head: Buffer) => Buffer.concat([head, noiseBytes(500, 1)])

describe('imageSize', () => {
  it.each([
    ['png', png(4000, 3000)],
    ['gif', gif(4000, 3000)],
    ['jpeg', jpeg(4000, 3000)],
    ['jpeg', jpeg(4000, 3000, 0xc2)],
    ['webp', webp(4000, 3000, 'VP8X')],
    ['webp', webp(4000, 3000, 'VP8L')],
    ['webp', webp(4000, 3000, 'VP8 ')],
    ['avif', avif(4000, 3000)],
  ])('reads the size of a %s', (format, head) => {
    expect(imageSize(withTail(head))).toEqual({
      format,
      width: 4000,
      height: 3000,
    })
  })

  it('reads the frame of a JPEG after its other segments', () => {
    // The Huffman table (C4) comes before the frame, and isn't one.
    expect(imageSize(jpeg(640, 480))).toMatchObject({ width: 640, height: 480 })
  })

  it.each([
    ['noise', noiseBytes(500, 2)],
    ['a short file', Buffer.from('GIF8')],
    ['a font', Buffer.concat([Buffer.from([0, 1, 0, 0]), noiseBytes(100, 3)])],
    [
      'a JPEG with no frame',
      Buffer.from([0xff, 0xd8, 0x00, 0x00, 0, 0, 0, 0, 0, 0]),
    ],
  ])('gives null for %s', (_, data) => {
    expect(imageSize(data)).toBeNull()
  })
})
