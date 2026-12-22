/**
 * The first bytes of image files, as the formats give them, for the tests
 * of the image size and of `large-asset`. Pass one as `asset.header` to
 * `writeExport()`.
 */

export function png(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(25)
  ihdr.writeUInt32BE(13, 0)
  ihdr.write('IHDR', 4, 'ascii')
  ihdr.writeUInt32BE(width, 8)
  ihdr.writeUInt32BE(height, 12)
  ihdr.set([8, 6, 0, 0, 0], 16)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ihdr,
  ])
}

export function gif(width: number, height: number): Buffer {
  const head = Buffer.alloc(13)
  head.write('GIF89a', 0, 'ascii')
  head.writeUInt16LE(width, 6)
  head.writeUInt16LE(height, 8)
  return head
}

/**
 * A JPEG with an APP0 (JFIF), an APP1 (Exif) and a DHT segment before its
 * frame: `sof` 0xc0 is baseline, 0xc2 is progressive.
 */
export function jpeg(width: number, height: number, sof = 0xc0): Buffer {
  const segment = (marker: number, payload: Buffer) => {
    const length = Buffer.alloc(2)
    length.writeUInt16BE(payload.length + 2)
    return Buffer.concat([Buffer.from([0xff, marker]), length, payload])
  }
  const frame = Buffer.alloc(15)
  frame[0] = 8
  frame.writeUInt16BE(height, 1)
  frame.writeUInt16BE(width, 3)
  frame[5] = 3
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
    segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), Buffer.alloc(300)])),
    segment(0xc4, Buffer.alloc(30)),
    segment(sof, frame),
  ])
}

/** A WebP in one of its three forms: extended, lossless or lossy. */
export function webp(
  width: number,
  height: number,
  form: 'VP8X' | 'VP8L' | 'VP8 ' = 'VP8X',
): Buffer {
  const head = Buffer.alloc(30)
  head.write('RIFF', 0, 'ascii')
  head.writeUInt32LE(22, 4)
  head.write('WEBP', 8, 'ascii')
  head.write(form, 12, 'ascii')
  head.writeUInt32LE(10, 16)
  if (form === 'VP8X') {
    head.writeUIntLE(width - 1, 24, 3)
    head.writeUIntLE(height - 1, 27, 3)
  } else if (form === 'VP8L') {
    head[20] = 0x2f
    head.writeUInt32LE((width - 1) | ((height - 1) << 14), 21)
  } else {
    head.set([0x9d, 0x01, 0x2a], 23)
    head.writeUInt16LE(width, 26)
    head.writeUInt16LE(height, 28)
  }
  return head
}

/** An AVIF: a `ftyp` box, then the `ispe` box that has the size. */
export function avif(width: number, height: number): Buffer {
  const ftyp = Buffer.alloc(20)
  ftyp.writeUInt32BE(20, 0)
  ftyp.write('ftypavif', 4, 'ascii')
  ftyp.write('mif1miaf', 12, 'ascii')
  const ispe = Buffer.alloc(20)
  ispe.writeUInt32BE(20, 0)
  ispe.write('ispe', 4, 'ascii')
  ispe.writeUInt32BE(width, 12)
  ispe.writeUInt32BE(height, 16)
  return Buffer.concat([ftyp, Buffer.alloc(40), ispe])
}
