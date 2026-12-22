import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { imageSize } from '../export/image-size'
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
      const size = imageSize(readFileSync(join(context.graph.dist, asset.path)))
      if (!size) continue

      // The file size of a photo goes with its number of pixels.
      const longSide = Math.max(size.width, size.height)
      const options: { part: number; fix: string }[] = []
      if (longSide > MAX_SIDE) {
        options.push({
          part: 1 - (MAX_SIDE / longSide) ** 2,
          fix: `Scale it down to ${grouped(MAX_SIDE)} px on the long side.`,
        })
      }
      if (size.format === 'png' || size.format === 'jpeg') {
        options.push({ part: WEBP_SAVING, fix: 'Convert it to WebP.' })
      }
      const [best] = options.sort((a, b) => b.part - a.part)
      if (!best) continue
      const saving = {
        bytes: Math.round(asset.bytes * best.part),
        gzip: Math.round(asset.gzip * best.part),
      }
      if (saving.bytes < MIN_SAVING) continue

      findings.push({
        subject: asset.path,
        size: { bytes: asset.bytes, gzip: asset.gzip },
        message: `an image of ${grouped(size.width)} × ${grouped(size.height)} px`,
        chain: context.chain(asset.modules),
        fix: best.fix,
        saving,
        data: { ...size },
      })
    }
    return findings
  },
}
