import type { Game } from './games'
import type { ListEntry, ListType } from './types'

/** Want reads gold (something to hunt for), trade reads emerald (something on offer). */
export const LIST_TYPES: Record<ListType, { name: string; explanation: string; accent: string }> = {
  WANT: { name: 'Want', explanation: 'Cards you are looking for', accent: 'var(--gold)' },
  TRADE: { name: 'Trade', explanation: 'Cards you offer to others', accent: 'var(--emerald)' },
  OTHER: { name: 'Other', explanation: 'Any cards, for whatever you like', accent: 'var(--ink)' },
}

export const countCards = (entries: { quantity: number }[]) => entries.reduce((sum, e) => sum + e.quantity, 0)
export const cards = (count: number) => `${count} card${count === 1 ? '' : 's'}`

const GAME_NAMES: Record<Game, string> = { MTG: 'Magic: The Gathering', YUGIOH: 'Yu-Gi-Oh!' }

/** "My wants · Magic: The Gathering", then "2x Lightning Bolt [M10 #146]" and so on, for pasting into a chat. */
export function listAsText(list: { name: string; game: Game }, entries: ListEntry[]): string {
  const rows = entries.map(({ quantity, cardName, card, foil }) => {
    const printing = card ? ` [${card.setCode} #${card.collectorNumber}]` : ''
    return `${quantity}x ${cardName}${printing}${foil ? (list.game === 'YUGIOH' ? ' *Holo*' : ' *Foil*') : ''}`
  })
  return [`${list.name} · ${GAME_NAMES[list.game]}`, ...rows].join('\n')
}
