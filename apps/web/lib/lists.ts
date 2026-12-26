import type { CardPrice, ListEntry, ListType } from './types'

/** Want reads gold (something to hunt for), trade reads emerald (something on offer). */
export const LIST_TYPES: Record<ListType, { name: string; explanation: string; accent: string }> = {
  WANT: { name: 'Want', explanation: 'Cards you are looking for', accent: 'var(--gold)' },
  TRADE: { name: 'Trade', explanation: 'Cards you offer to others', accent: 'var(--emerald)' },
  OTHER: { name: 'Other', explanation: 'Any cards, for whatever you like', accent: 'var(--ink)' },
}

export const countCards = (entries: { quantity: number }[]) => entries.reduce((sum, e) => sum + e.quantity, 0)
export const cards = (count: number) => `${count} card${count === 1 ? '' : 's'}`

/** "2x Lightning Bolt" and so on, one line per card whatever its versions, for pasting elsewhere. */
export function listAsText(entries: Pick<ListEntry, 'cardName' | 'quantity'>[]): string {
  const copies = new Map<string, number>()
  for (const { cardName, quantity } of entries) copies.set(cardName, (copies.get(cardName) ?? 0) + quantity)
  return [...copies].map(([name, quantity]) => `${quantity}x ${name}`).join('\n')
}

/** What all copies on a list cost together, and how many copies have no known price to count. */
export function totalPrice(entries: { quantity: number; price: CardPrice | null }[]) {
  const priced = entries.filter((e) => e.price)
  return {
    amount: priced.reduce((sum, e) => sum + e.quantity * e.price!.amount, 0),
    unpriced: countCards(entries) - countCards(priced),
  }
}

/** What the API calls the want list for the missing cards of a set (its routes/copies.ts). */
export function missingListName(set: string): string {
  const name = `Missing from ${set}`
  return name.length > 60 ? `${name.slice(0, 59)}…` : name
}
