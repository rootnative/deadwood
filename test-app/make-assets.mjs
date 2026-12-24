import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

const KB = 1024

/**
 * Writes the images and the JSON file of the app to `folder`. Their content
 * is noise from a fixed generator, so they stay large after compression, and
 * the repository doesn't need large files.
 */
export function makeAssets(folder) {
  for (const copy of ['a', 'b']) {
    mkdirSync(join(folder, copy), { recursive: true })
    for (const scale of [1, 2, 3]) {
      const suffix = scale === 1 ? '' : `@${scale}x`
      writeFileSync(
        join(folder, copy, `logo${suffix}.png`),
        png(32 * scale, scale),
      )
    }
  }
  writeFileSync(join(folder, 'photo.png'), png(300, 4))
  const text = noise(80 * KB, 5).toString('base64')
  const rows = Object.fromEntries(
    (text.match(/.{32}/g) ?? []).map((value, i) => [`k${i}`, value]),
  )
  writeFileSync(join(folder, 'table.json'), JSON.stringify(rows))
}

/** A square RGB image of noise. */
function png(side, seed) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(side, 0)
  header.writeUInt32BE(side, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = side * 3 + 1
  const pixels = noise(side * row, seed)
  // The first byte of each row is its filter, and 0 is no filter.
  for (let y = 0; y < side; y++) pixels[y * row] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, sum])
}

function noise(length, seed) {
  const out = Buffer.alloc(length)
  let state = seed
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    out[i] = state >>> 24
  }
  return out
}
