#!/usr/bin/env node
// Builds each deadwood brand asset from the geometry below. `assets/brand/*`
// and `site/static/img/*` are generated: edit this file, run
// `pnpm run build:brand`, and commit all of them.
//
// The mark is a cut stump with a new leaf. The flared base and the ring on the
// cut face are necessary: without them the stump looks like a plant pot.
//
// The PNG comes from the small renderer in this file. An external tool such as
// macOS QuickLook adds a white background, so the PNG is not transparent.

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const VIEWBOX = 64

const LIGHT = {
  bark: '#5d4037',
  cut: '#d7b899',
  ring: '#a47e5f',
  leafLit: '#8bc34a',
  leafShade: '#558b2f',
}

const DARK = {
  bark: '#8d6e63',
  cut: '#ecd9c3',
  ring: '#b08968',
  leafLit: '#aed581',
  leafShade: '#7cb342',
}

// A path is a start point, then cubic curves of three points each. The SVG and
// the PNG both read it, so the two can't differ.
function ellipse(cx, cy, rx, ry) {
  const k = 0.5523
  return [
    [cx - rx, cy],
    [cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry],
    [cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy],
    [cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry],
    [cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy],
  ]
}

const MARK_SHAPES = [
  {
    tone: 'bark',
    path: [
      [10, 39],
      [10, 48, 9, 53, 4, 57],
      [16, 62.5, 48, 62.5, 60, 57],
      [55, 53, 54, 48, 54, 39],
    ],
  },
  { tone: 'cut', path: ellipse(32, 39, 22, 8.5) },
  { tone: 'ring', path: ellipse(32, 39, 12.5, 4.6) },
  { tone: 'cut', path: ellipse(32, 39, 9.5, 3.2) },
  {
    tone: 'leafLit',
    path: [
      [31, 40],
      [22, 20, 32, 5, 54, 3],
      [44, 11, 35, 22, 31, 40],
    ],
  },
  {
    tone: 'leafShade',
    path: [
      [31, 40],
      [35, 22, 44, 11, 54, 3],
      [57, 21, 49, 33, 34, 33],
      [32.8, 35, 32.2, 38, 31, 40],
    ],
  },
]

const COMPACT_SHAPES = [
  {
    tone: 'bark',
    path: [
      [8, 43],
      [8, 50, 7, 54, 3, 58],
      [16, 63.5, 48, 63.5, 61, 58],
      [57, 54, 56, 50, 56, 43],
    ],
  },
  { tone: 'cut', path: ellipse(32, 43, 24, 9) },
  {
    tone: 'leafLit',
    path: [
      [28, 44],
      [16, 20, 30, 3, 58, 2],
      [61, 26, 51, 38, 34, 37],
      [33, 40, 33, 42, 33, 44],
    ],
  },
]

function pathData([start, ...curves]) {
  return [
    `M ${start.join(' ')}`,
    ...curves.map((c) => `C ${c.join(' ')}`),
    'Z',
  ].join(' ')
}

function markSvg({ shapes, tones, note }) {
  return [
    ...(note ? [`<!-- ${note} -->`] : []),
    `<svg xmlns="http://www.w3.org/2000/svg" width="${VIEWBOX}" height="${VIEWBOX}" viewBox="0 0 ${VIEWBOX} ${VIEWBOX}" fill="none" role="img" aria-label="deadwood">`,
    '  <title>deadwood</title>',
    ...shapes.map(
      (s) => `  <path d="${pathData(s.path)}" fill="${tones[s.tone]}" />`,
    ),
    '</svg>',
    '',
  ].join('\n')
}

const CURVE_STEPS = 48

function toPolygon([start, ...curves]) {
  const points = [start]
  for (const [x1, y1, x2, y2, x3, y3] of curves) {
    const [x0, y0] = points[points.length - 1]
    for (let i = 1; i <= CURVE_STEPS; i++) {
      const t = i / CURVE_STEPS
      const u = 1 - t
      const at = (a, b, c, d) =>
        u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d
      points.push([at(x0, x1, x2, x3), at(y0, y1, y2, y3)])
    }
  }
  return points
}

function crossings(polygon, y) {
  const xs = []
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi)
  }
  return xs.sort((a, b) => a - b)
}

const SAMPLES = 4

function renderPng({ shapes, tones, size }) {
  const layers = shapes.map((s) => ({
    polygon: toPolygon(s.path),
    rgb: [1, 3, 5].map((i) => parseInt(tones[s.tone].slice(i, i + 2), 16)),
  }))
  const width = size * SAMPLES
  const unit = VIEWBOX / width
  const sums = new Float64Array(size * size * 4)

  for (let row = 0; row < width; row++) {
    const top = new Array(width).fill(null)
    for (const { polygon, rgb } of layers) {
      const xs = crossings(polygon, (row + 0.5) * unit)
      for (let i = 0; i < xs.length; i += 2) {
        const from = Math.max(0, Math.ceil(xs[i] / unit - 0.5))
        const to = Math.min(width, Math.ceil(xs[i + 1] / unit - 0.5))
        top.fill(rgb, from, to)
      }
    }
    const y = Math.floor(row / SAMPLES)
    top.forEach((rgb, column) => {
      if (!rgb) return
      const at = (y * size + Math.floor(column / SAMPLES)) * 4
      for (let k = 0; k < 3; k++) sums[at + k] += rgb[k]
      sums[at + 3]++
    })
  }

  const rgba = Buffer.alloc(size * size * 4)
  for (let at = 0; at < rgba.length; at += 4) {
    const hits = sums[at + 3]
    if (hits === 0) continue
    for (let k = 0; k < 3; k++) rgba[at + k] = Math.round(sums[at + k] / hits)
    rgba[at + 3] = Math.round((hits / SAMPLES ** 2) * 255)
  }
  return encodePng(rgba, size)
}

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) {
    c ^= byte
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function encodePng(rgba, size) {
  const stride = size * 4
  const raw = Buffer.alloc((stride + 1) * size)
  for (let y = 0; y < size; y++) {
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bits per channel
  header[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const DARK_NOTE = 'Lighter tones, for a dark surface.'

const mark = markSvg({ shapes: MARK_SHAPES, tones: LIGHT })
const markDark = markSvg({ shapes: MARK_SHAPES, tones: DARK, note: DARK_NOTE })

const outputs = {
  'assets/brand/deadwood-mark.svg': mark,
  'assets/brand/deadwood-mark-dark.svg': markDark,
  'assets/brand/deadwood-mark-compact.svg': markSvg({
    shapes: COMPACT_SHAPES,
    tones: LIGHT,
    note: 'Fewer shapes, for a favicon and for sizes below 24 px.',
  }),
  'assets/brand/deadwood-mark.png': renderPng({
    shapes: MARK_SHAPES,
    tones: LIGHT,
    size: 512,
  }),
  'assets/brand/deadwood-mark-dark.png': renderPng({
    shapes: MARK_SHAPES,
    tones: DARK,
    size: 512,
  }),
  'site/static/img/logo.svg': mark,
  'site/static/img/logo-dark.svg': markDark,
  'site/static/img/favicon.png': renderPng({
    shapes: COMPACT_SHAPES,
    tones: LIGHT,
    size: 180,
  }),
}

for (const [name, contents] of Object.entries(outputs)) {
  const file = path.join(ROOT, name)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, contents)
  console.log(name)
}
