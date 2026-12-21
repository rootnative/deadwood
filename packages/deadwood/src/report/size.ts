const UNITS: Record<string, number> = { b: 1, kb: 1024, mb: 1024 * 1024 }

/**
 * Reads a size with a unit, such as `900kb`, `1.5 MB` or `512b`, and gives
 * it in bytes. A KB is 1,024 bytes, as in the output. `null` when the text
 * isn't a size above zero.
 */
export function parseSize(text: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb)$/i.exec(text.trim())
  if (!match) return null
  const unit = UNITS[(match[2] ?? '').toLowerCase()] ?? 1
  const bytes = Math.round(Number(match[1]) * unit)
  return bytes > 0 ? bytes : null
}
