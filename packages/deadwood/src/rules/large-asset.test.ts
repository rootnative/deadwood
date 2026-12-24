import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readExport } from '../export/read'
import type { ExportGraph } from '../export/types'
import { avif, gif, jpeg, png, webp } from '../testing/images'
import { writeExport } from '../testing/write-export'
import { largeAsset } from './large-asset'
import { type Finding, runRules } from './rule'

let dist: string
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'deadwood-large-asset-'))
})
afterEach(() => {
  rmSync(dist, { recursive: true, force: true })
})

const KB = 1024
const PHOTO = '/assets/images/photo.png'

/** The layout shows one image file. */
function readApp(header: Buffer, bytes: number, path = PHOTO): ExportGraph {
  writeExport(dist, {
    bundles: [
      {
        name: 'entry',
        modules: [
          { id: 1, path: '/node_modules/expo-router/entry.js', deps: [2] },
          { id: 2, path: '/app?ctx=1', deps: [3] },
          { id: 3, path: '/app/_layout.tsx', deps: [4] },
          {
            id: 4,
            path: '/images/photo.png',
            asset: { path, bytes, header, form: 'uri' },
          },
        ],
        roots: [1],
      },
    ],
  })
  return readExport(dist)
}

const check = (graph: ExportGraph): Finding[] => runRules(graph, [largeAsset])

describe('large-asset', () => {
  it('finds an image with more pixels than a screen shows', () => {
    const graph = readApp(png(4000, 3000), 300 * KB)
    const photo = graph.assets.get(PHOTO)
    // 3,000 px of 4,000 on the long side keeps 9/16 of the pixels.
    const part = 1 - (3000 / 4000) ** 2

    expect(check(graph)).toEqual([
      {
        rule: 'large-asset',
        subject: PHOTO,
        size: { bytes: 300 * KB, gzip: photo?.gzip },
        saving: {
          bytes: Math.round(300 * KB * part),
          gzip: Math.round((photo?.gzip ?? 0) * part),
        },
        message: 'an image of 4,000 × 3,000 px',
        chain: ['app/_layout.tsx', 'images/photo.png'],
        fix: 'Scale it down to 3,000 px on the long side.',
        docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/large-asset.md',
        data: { format: 'png', width: 4000, height: 3000 },
      },
    ])
  })

  it('gives WebP for a PNG or a JPEG that a screen can show', () => {
    const graph = readApp(jpeg(2000, 1500), 200 * KB, '/assets/photo.jpg')
    const [found] = check(graph)

    expect(found?.fix).toBe('Convert it to WebP.')
    expect(found?.saving.bytes).toBe(Math.round(200 * KB * 0.25))
  })

  it('gives the fix with the larger saving when both can apply', () => {
    // 3,100 px: scaling saves 6%, and WebP saves 25%.
    const [found] = check(readApp(png(3100, 2000), 200 * KB))

    expect(found?.fix).toBe('Convert it to WebP.')
  })

  it('scales a WebP with more pixels than a screen shows', () => {
    const graph = readApp(webp(6000, 4000), 400 * KB, '/assets/photo.webp')

    expect(check(graph)[0]?.fix).toBe(
      'Scale it down to 3,000 px on the long side.',
    )
  })

  it.each([
    ['webp', webp(2000, 1500)],
    ['avif', avif(2000, 1500)],
    ['gif', gif(2000, 1500)],
  ])('finds nothing for a %s that a screen can show', (format, header) => {
    const graph = readApp(header, 200 * KB, `/assets/photo.${format}`)

    expect(check(graph)).toEqual([])
  })

  it('finds nothing for an image of 100 KB or less', () => {
    expect(check(readApp(png(4000, 3000), 100 * KB))).toEqual([])
  })

  it('measures the bytes of an image, not its gzip size', () => {
    // Zeros gzip to almost nothing. A server sends the image as it is.
    const header = Buffer.concat([jpeg(2000, 1500), Buffer.alloc(150 * KB)])
    const graph = readApp(header, header.length, '/assets/photo.jpg')

    expect(graph.assets.get('/assets/photo.jpg')?.gzip).toBeLessThan(10 * KB)
    expect(check(graph)).toHaveLength(1)
  })

  it('finds nothing when the saving is under 10 KB', () => {
    // 3,050 px: scaling saves 3% of 200 KB, and a WebP can't be a WebP.
    const graph = readApp(webp(3050, 2000), 200 * KB, '/assets/photo.webp')

    expect(check(graph)).toEqual([])
  })

  it('finds nothing for a file that the name says is an image, but is not', () => {
    expect(check(readApp(Buffer.from('not an image'), 200 * KB))).toEqual([])
  })

  it('adds the saving of each scale on iOS, and names the largest one', () => {
    const NATIVE = '/assets/images/photo.jpg'
    writeExport(dist, {
      platform: 'ios',
      bundles: [
        {
          name: 'index',
          modules: [
            {
              id: 1,
              path: '/images/photo.jpg',
              asset: {
                path: NATIVE,
                bytes: 100 * KB,
                header: jpeg(2000, 1000),
                scales: [{ bytes: 400 * KB, header: jpeg(6000, 3000) }],
              },
            },
          ],
          roots: [1],
        },
      ],
    })
    const [found] = check(readExport(dist, 'ios'))

    expect(found?.subject).toBe(NATIVE)
    expect(found?.size.bytes).toBe(500 * KB)
    expect(found?.message).toBe('an image of 6,000 × 3,000 px')
    // Only the largest scale has more pixels than a screen shows.
    expect(found?.saving.bytes).toBe(300 * KB)
  })

  it('finds nothing for a font', () => {
    const graph = readApp(
      Buffer.from([0, 1, 0, 0]),
      300 * KB,
      '/assets/fonts/Serif.ttf',
    )

    expect(check(graph)).toEqual([])
  })
})
