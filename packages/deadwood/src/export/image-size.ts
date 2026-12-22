export interface ImageSize {
  format: 'png' | 'jpeg' | 'gif' | 'webp' | 'avif'
  width: number
  height: number
}

/**
 * The format and the size in pixels of an image, from the header of its
 * file. The name of the file doesn't count. `null` for another file.
 */
export function imageSize(data: Buffer): ImageSize | null {
  if (data.length < 10) return null
  const ascii = (start: number, end: number) =>
    data.length >= end ? data.toString('ascii', start, end) : ''
  if (data.length >= 24 && ascii(12, 16) === 'IHDR' && data[0] === 0x89) {
    const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)]
    return { format: 'png', width, height }
  }
  if (/^GIF8[79]a$/.test(ascii(0, 6))) {
    const [width, height] = [data.readUInt16LE(6), data.readUInt16LE(8)]
    return { format: 'gif', width, height }
  }
  if (data[0] === 0xff && data[1] === 0xd8) return jpegSize(data)
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return webpSize(data)
  if (ascii(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii(8, 12))) {
    return avifSize(data)
  }
  return null
}

// A JPEG is a list of segments. The frame (SOF0 to SOF15) has the size.
// C4 (DHT), C8 and CC are in that range, but aren't frames.
function jpegSize(data: Buffer): ImageSize | null {
  let at = 2
  while (at + 9 <= data.length) {
    if (data[at] !== 0xff) return null
    const marker = data[at + 1] as number
    if (marker === 0xff) {
      at += 1
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2
      continue
    }
    const isFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    if (isFrame) {
      const [height, width] = [
        data.readUInt16BE(at + 5),
        data.readUInt16BE(at + 7),
      ]
      return { format: 'jpeg', width, height }
    }
    at += 2 + data.readUInt16BE(at + 2)
  }
  return null
}

function webpSize(data: Buffer): ImageSize | null {
  if (data.length < 30) return null
  const form = data.toString('ascii', 12, 16)
  if (form === 'VP8X') {
    const [width, height] = [
      data.readUIntLE(24, 3) + 1,
      data.readUIntLE(27, 3) + 1,
    ]
    return { format: 'webp', width, height }
  }
  if (form === 'VP8L') {
    const bits = data.readUInt32LE(21)
    const [width, height] = [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
    return { format: 'webp', width, height }
  }
  if (form === 'VP8 ') {
    const [width, height] = [
      data.readUInt16LE(26) & 0x3fff,
      data.readUInt16LE(28) & 0x3fff,
    ]
    return { format: 'webp', width, height }
  }
  return null
}

function avifSize(data: Buffer): ImageSize | null {
  const at = data.indexOf('ispe', 0, 'ascii')
  if (at < 0 || at + 16 > data.length) return null
  const [width, height] = [
    data.readUInt32BE(at + 8),
    data.readUInt32BE(at + 12),
  ]
  return { format: 'avif', width, height }
}
