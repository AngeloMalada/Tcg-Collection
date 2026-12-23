/*
 * The Android app's search (data/model/FuzzySearch.kt). A query matches when each of its words is
 * found as a word prefix, inside a word, as the initials of consecutive words ("bewd" → Blue-Eyes
 * White Dragon), or with a typo or two. Accents, case and punctuation are ignored.
 */

/** Lower case, no accents, punctuation turned into spaces; "Urza's" and "Urzas" are the same. */
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** How well [query] matches [fields], most important first, or null when it does not. */
export function score(query: string, fields: string[]): number | null {
  const q = normalize(query)
  if (!q) return 0
  const normalized = fields.map(normalize).filter(Boolean)

  // The whole query found in one field ranks highest.
  const whole = normalized.flatMap((field, i) => {
    const s = field === q ? 1000 : field.startsWith(q) ? 920 : field.includes(` ${q}`) ? 880 : field.includes(q) ? 840 : null
    return s === null ? [] : [s - i * 25]
  })
  if (whole.length > 0) return Math.max(...whole)

  // Otherwise every word of the query must match a word of some field.
  const fieldWords = normalized.map((field) => field.split(' '))
  const tokens = q.split(' ')
  let total = 0
  for (const token of tokens) {
    const scores = fieldWords.flatMap((words, i) => {
      const s = tokenScore(token, words)
      return s === null ? [] : [s - i * 25]
    })
    if (scores.length === 0) return null
    total += Math.max(...scores)
  }
  return Math.trunc(total / tokens.length)
}

function tokenScore(token: string, words: string[]): number | null {
  let best = 0
  for (const word of words) {
    if (word === token) best = Math.max(best, 700)
    else if (word.startsWith(token)) best = Math.max(best, 650)
    else if (token.length >= 3 && word.includes(token)) best = Math.max(best, 520)
  }
  if (best > 0) return best

  if (token.length >= 2 && words.map((w) => w[0]).join('').includes(token)) best = 560

  const allowed = token.length <= 3 ? 0 : token.length <= 6 ? 1 : 2
  if (allowed > 0) {
    for (const word of words) {
      const whole = distance(token, word, allowed)
      if (whole !== null) best = Math.max(best, 480 - whole * 60)
      if (word.length > token.length) {
        const prefix = distance(token, word.slice(0, token.length), allowed) // still typing
        if (prefix !== null) best = Math.max(best, 450 - prefix * 60)
      }
    }
  }
  return best > 0 ? best : null
}

/** Edits, including swapped neighbours, that turn [a] into [b], or null when it takes more than [max]. */
export function distance(a: string, b: string, max: number): number | null {
  if (Math.abs(a.length - b.length) > max) return null
  let beforePrevious: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, beforePrevious[j - 2]! + 1)
      row.push(v)
    }
    if (Math.min(...row) > max) return null
    beforePrevious = previous
    previous = row
  }
  return previous[b.length]! <= max ? previous[b.length]! : null
}

/** The items matching [query], best first; equally good ones keep their order. */
export function search<T>(items: T[], query: string, fields: (item: T) => string[]): T[] {
  if (!normalize(query)) return items
  return items
    .flatMap((item) => {
      const s = score(query, fields(item))
      return s === null ? [] : [{ item, s }]
    })
    .sort((a, b) => b.s - a.s)
    .map(({ item }) => item)
}

/** The items matching [query] in their own order, for lists the user sorted. */
export const filter = <T>(items: T[], query: string, fields: (item: T) => string[]) =>
  normalize(query) ? items.filter((item) => score(query, fields(item)) !== null) : items
