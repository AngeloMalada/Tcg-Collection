/*
 * Finds the printed code of a card in the text read on a photo. Reading the text happens on the phone
 * or in the browser; photos never get here.
 */

/** A line of text on the photo: its left edge, vertical middle and height, in any unit. */
export type Line = { text: string; x: number; y: number; height: number }

type Text = Pick<Line, 'text'>

// --- Yu-Gi-Oh! ---

/** RA02-EN023: set, region and number. The number is always the last three characters. */
export type PrintedCode = { set: string; region: string; number: string }

/** The region is tiny print that is often misread, "L:N" for "EN", so anything may stand there. */
const CODE = /(?<![A-Z0-9])([A-Z0-9]{2,5})(?:[-.:_~=]([^\s/]{0,4}?)|([A-Z]{2})(?=[0-9OIL]{3}))([A-Z0-9]{3})(?![A-Z0-9])/g

export function printedCodes(lines: Text[]): PrintedCode[] {
  return lines.flatMap(({ text }) => {
    const upper = text.toUpperCase().replace(/[–—·•]/g, '-').replace(/\s*-\s*/g, '-')
    // Spaces may be read where there are none.
    return [...new Set([upper, upper.replace(/\s/g, '')])].flatMap((line) =>
      [...line.matchAll(CODE)].map(([, set, region, joinedRegion, number]) => ({
        set: set!,
        region: region ?? joinedRegion ?? '',
        number: number!,
      })),
    )
  })
}

const LOOKALIKES: Record<string, string> = { O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6' }
const blur = (text: string) => text.replace(/[OILSBZG]/g, (ch) => LOOKALIKES[ch]!)

/** The items whose [keyOf] is [key]; if there are none, those that only differ in characters that look alike. */
export function alike<T>(items: T[], key: string, keyOf: (item: T) => string): T[] {
  const same = items.filter((item) => keyOf(item).toUpperCase() === key)
  return same.length > 0 ? same : items.filter((item) => blur(keyOf(item).toUpperCase()) === blur(key))
}

/** How a region is written on English cards: "", "E" or "EN". Regions of one length have the same numbers. */
const likeEnglish = (region: string) => 'EN'.slice(0, region.length)

export const englishCode = ({ set, region, number }: PrintedCode) => `${set}-${likeEnglish(region)}${number}`

/**
 * The cards of a set with the number of [code], and whether that is certain: in some old sets SDK-E036 is
 * another card than SDK-036.
 */
export function cardsWithCode<T extends { collectorNumber: string }>(cards: T[], code: PrintedCode): { cards: T[]; isCertain: boolean } {
  const found = alike(cards, code.number, (c) => c.collectorNumber.slice(-3))
  const regionOf = (card: T) => card.collectorNumber.slice(card.collectorNumber.indexOf('-') + 1, -3)
  const sameRegion = found.filter((c) => likeEnglish(regionOf(c)) === likeEnglish(code.region))
  return sameRegion.length > 0 ? { cards: sameRegion, isCertain: true } : { cards: found, isCertain: false }
}

/**
 * The number at the bottom left of a card, 89631139, which is the same in every language and on every
 * print. Hardly any wrong number belongs to a card.
 */
export const passcodes = (lines: Text[]): number[] => [
  ...new Set(
    lines.flatMap(({ text }) =>
      [text, text.replace(/(?<!\d)(\d{4}) (?=\d{4}(?!\d))/g, '$1')].flatMap((line) =>
        [...line.toUpperCase().matchAll(/(?<![A-Z0-9])[0-9OILSBZG]{8}(?![A-Z0-9])/g)]
          .filter(([code]) => code.replace(/\D/g, '').length >= 6)
          .map(([code]) => Number(blur(code))),
      ),
    ),
  ),
]

/** Asian sets share codes with ours, but number their cards their own way. */
export const isAsian = ({ region }: PrintedCode) => /^(J|JP|JA|K|KR|AE|SC|TC|CN)$/.test(region)

// --- Magic ---

/** "FDN • EN" at the bottom left of cards since 2015. Finds some ordinary words too: check against real sets. */
export const printedSets = (lines: Text[]): string[] => [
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

/**
 * The collector number, without leading zeros. It looks like "0123" or "123/281"; only when there is no
 * such number can it be any other, because rules texts are full of them.
 */
export function printedNumbers(lines: Text[]): string[] {
  for (const format of [/(?<!\d)(0\d{3}|\d{3}(?=\/\d{3}))(?!\d)/g, /\b[CURMSTLP] ?(\d{1,4})\b/g, /(?<![\d/+])(\d{1,4})(?![\d/])/g]) {
    const found = lines.flatMap(({ text }) => [...text.matchAll(format)].map((m) => plainNumber(m[1]!)))
    if (found.length > 0) return [...new Set(found)]
  }
  return []
}

export const plainNumber = (collectorNumber: string) => collectorNumber.replace(/^0+(?=\d)/, '')
