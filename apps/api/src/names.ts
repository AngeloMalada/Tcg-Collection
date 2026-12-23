/**
 * Card names as people write them: any case, straight or curly quotes, any dash, and
 * double-faced cards by their front face only. The Android app has the same rules in TradeMatcher.
 */
export const nameKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .split(' // ')[0]!
    .replace(/\s+/g, ' ')
    .trim()

/** Adds up the counts of items with the same card name. Look names up with [nameKey]. */
export function countBy<T>(items: T[], nameOf: (item: T) => string, countOf: (item: T) => number) {
  const totals = new Map<string, number>()
  for (const item of items) {
    const key = nameKey(nameOf(item))
    totals.set(key, (totals.get(key) ?? 0) + countOf(item))
  }
  return totals
}

/** Reads a decklist with one card per line: "3 Blue-Eyes White Dragon", "1x Sol Ring" or just a name. */
export const parseDecklist = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [, quantity, name] = /^(\d+)\s*[xX]?\s+(.+)$/.exec(line) ?? []
      return {
        name: (name ?? line).slice(0, 500),
        quantity: Math.min(99, Math.max(1, Number(quantity ?? 1))),
      }
    })
