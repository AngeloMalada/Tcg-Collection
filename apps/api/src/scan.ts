/*
 * Works out which card a photo shows from the text read on it, like CardDrop's card_names.py: by its
 * title, by the printed set code and by the passcode, cross-checked against each other. Reading the
 * text happens on the phone or in the browser; photos never get here.
 */
import type { Game } from './schema.js'

/** A line of text on the photo: its left edge, vertical middle and height, in any unit. */
export type Line = { text: string; x: number; y: number; height: number }

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .replace(/[’‘]/g, "'")
    .toUpperCase()

/** How alike two texts are, 0–100: the share of characters in their longest common subsequence. */
export function ratio(a: string, b: string, atLeast = 0): number {
  const total = a.length + b.length
  if (total === 0) return 0
  const possible = (common: number) => (200 * common) / total
  if (possible(Math.min(a.length, b.length)) < atLeast) return 0
  let previous = new Uint16Array(b.length + 1)
  let row = new Uint16Array(b.length + 1)
  for (let i = 0; i < a.length; i++) {
    const ch = a.charCodeAt(i)
    for (let j = 0; j < b.length; j++) {
      row[j + 1] = ch === b.charCodeAt(j) ? previous[j]! + 1 : Math.max(previous[j + 1]!, row[j]!)
    }
    // Even if every character still to come matched, it would not be enough.
    if (possible(row[b.length]! + a.length - i - 1) < atLeast) return 0
    ;[previous, row] = [row, previous]
  }
  return possible(previous[b.length]!)
}

/** Longer lines are card text, not a title. */
const MAX_TITLE = 70

/** Each line, and neighbours joined, because titles sometimes get read in two pieces. */
function candidates(lines: Line[]) {
  return lines.flatMap((a, i) => {
    const b = lines[i + 1]
    const single = { text: a.text, index: i }
    if (!b) return [single]
    const sameRow = Math.abs(a.y - b.y) < Math.max(a.height, b.height) / 2
    const [first, second] = !sameRow || a.x <= b.x ? [a, b] : [b, a]
    return [single, { text: `${first.text} ${second.text}`, index: i }]
  })
}

const inOrder = (lines: Line[]) => lines.toSorted((a, b) => a.y - b.y)

export type TitleMatch = { name: string; confidence: number }

/** The card name most like a line of text, preferring lines near the top. */
export function matchTitle(game: Game, lines: Line[], names: string[]): TitleMatch {
  // Magic cards have keywords in their text that are also card names, such as "Lifelink".
  const linePenalty = game === 'MTG' ? 5 : 0.5
  // Of a double-faced card, the photo shows one side.
  const known = names.map((name) => plain(name.split(' // ')[0]!))
  let best = { name: '', confidence: 0 }
  const readable = inOrder(lines).filter((l) => (l.text.match(/[a-z]/gi)?.length ?? 0) >= 3)
  for (const { text, index } of candidates(readable)) {
    if (text.length > MAX_TITLE) continue
    const wanted = plain(text)
    // On ties, the longer, more complete name wins.
    const bonus = Math.min(text.length, 40) * 0.05 - index * linePenalty
    known.forEach((name, i) => {
      const found = ratio(wanted, name, best.confidence - bonus)
      if (found > 0 && found + bonus > best.confidence) best = { name: names[i]!, confidence: found + bonus }
    })
  }
  return { ...best, confidence: Math.min(100, Math.round(best.confidence)) }
}

/** How well [name] matches any text on the card. */
export const titleSimilarity = (name: string, lines: Line[]) =>
  Math.max(
    0,
    ...candidates(inOrder(lines))
      .filter((c) => c.text.length <= MAX_TITLE)
      .map((c) => ratio(plain(name.split(' // ')[0]!), plain(c.text))),
  )

// --- Yu-Gi-Oh! ---

/** LOB-EN005, MP25-EN201, SDK-001, DUNE-DE042: set, language, number. O, I and L may be misread digits. */
const SET_CODE = /(?<![A-Z0-9])([A-Z0-9]{2,5})-([A-Z]{0,2}?)([0-9OIL]{3})(?![A-Z0-9])/g

export type PrintedCode = { set: string; number: string; text: string }

export const printedCodes = (lines: { text: string }[]): PrintedCode[] =>
  lines.flatMap(({ text }) =>
    [...text.toUpperCase().replaceAll(' ', '').replace(/[–—]/g, '-').matchAll(SET_CODE)].map(
      ([code, set, , digits]) => ({ set: set!, number: digits!.replaceAll('O', '0').replace(/[IL]/g, '1'), text: code }),
    ),
  )

/** The code without its language, so that prints in every language match: LOB-DE005 → LOB-005. */
export function codeKey(collectorNumber: string): string {
  const [code] = printedCodes([{ text: collectorNumber }])
  return code ? `${code.set}-${code.number}` : collectorNumber.toUpperCase()
}

/** The 8-digit number at the bottom left of a card. */
export const printedPasscodes = (lines: Line[]): string[] =>
  lines.flatMap(({ text }) => text.replace(/o/gi, '0').match(/(?<!\d)\d{8}(?!\d)/g) ?? [])

// --- Magic ---

/** "FDN • EN" at the bottom left of cards since 2015. Finds some ordinary words too: check against real sets. */
export const printedSets = (lines: Line[]): string[] => [
  ...new Set(
    lines.flatMap(({ text }) =>
      [
        ...text
          .toUpperCase()
          .matchAll(/(?<![A-Z0-9])([A-Z0-9]{3,5}?)\s?[^A-Z0-9\s]{0,2}\s?(?:EN|DE|FR|IT|ES|SP|PT|JP|JA|KR|KO|RU|CS|CT|PH)(?![A-Z0-9])/g),
      ].map((m) => m[1]!),
    ),
  ),
]

/** Numbers that may be a collector number, "0123" and "123/281" alike, without leading zeros. */
export const printedNumbers = (lines: Line[]): string[] => [
  ...new Set(lines.flatMap(({ text }) => [...text.matchAll(/(?<![\d/])0*(\d{1,4})(?!\d)/g)].map((m) => m[1]!))),
]

export const plainNumber = (collectorNumber: string) => collectorNumber.replace(/^0+(?=\d)/, '')

/** The one item with the highest score, or undefined when it is too low or shared. */
export function clearBest<T>(items: T[], scoreOf: (item: T) => number, atLeast: number): T | undefined {
  const scored = items.map((item) => ({ item, score: scoreOf(item) })).sort((a, b) => b.score - a.score)
  const [first, second] = scored
  return first && first.score >= atLeast && first.score !== second?.score ? first.item : undefined
}
