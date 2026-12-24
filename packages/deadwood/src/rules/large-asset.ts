import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { type ImageSize, imageSize } from '../export/image-size'
import { grouped } from '../report/text'
import type { Rule, RuleFinding } from './rule'

const IMAGE = /\.(?:png|jpe?g|gif|webp|avif)$/i

// The limits are in bytes, not gzip: a server sends an image as it is, and
// an app keeps it as it is.
const MAX_BYTES = 100 * 1024

/** A smaller saving isn't worth the change. */
const MIN_SAVING = 10 * 1024

/** More pixels than a phone or a tablet shows on its long side. */
const MAX_SIDE = 3000

// Google's WebP study: lossy WebP files are 25–34% smaller than JPEG files
// of the same quality, and lossless WebP files are 26% smaller than PNG.
const WEBP_SAVING = 0.25

export const largeAsset: Rule = {
  id: 'large-asset',
  title: 'A large image that the app can make smaller',
  docs: 'https://github.com/rootnative/deadwood/blob/main/docs/rules/large-asset.md',
  check(context) {
    const findings: RuleFinding[] = []
    for (const asset of context.graph.assets.values()) {
      if (!IMAGE.test(asset.path) || asset.bytes <= MAX_BYTES) continue
      let largest: ImageSize | null = null
      let scaled = 0
      let webp = 0
      for (const file of asset.files) {
        const data = readFileSync(join(context.graph.dist, file))
        const size = imageSize(data)
        if (!size) continue
        if (!largest || longSide(size) > longSide(largest)) largest = size
        if (longSide(size) > MAX_SIDE) {
          // The file size of a photo goes with its number of pixels.
          scaled += data.length * (1 - (MAX_SIDE / longSide(size)) ** 2)
        }
        if (size.format === 'png' || size.format === 'jpeg') {
          webp += data.length * WEBP_SAVING
        }
      }
      if (!largest) continue

      const best =
        scaled > webp
          ? {
              bytes: scaled,
              fix: `Scale it down to ${grouped(MAX_SIDE)} px on the long side.`,
            }
          : { bytes: webp, fix: 'Convert it to WebP.' }
      const saving = {
        bytes: Math.round(best.bytes),
        gzip: Math.round((asset.gzip * best.bytes) / asset.bytes),
      }
      if (saving.bytes < MIN_SAVING) continue

      findings.push({
        subject: asset.path,
        size: { bytes: asset.bytes, gzip: asset.gzip },
        message: `an image of ${grouped(largest.width)} × ${grouped(largest.height)} px`,
        chain: context.chain(asset.modules),
        fix: best.fix,
        saving,
        data: { ...largest },
      })
    }
    return findings
  },
}

const longSide = (size: ImageSize) => Math.max(size.width, size.height)
