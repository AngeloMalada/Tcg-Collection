import { readItems } from './items.js'
import { briefCardsById, cardsById, listedCards, setNames, visibleLists } from './lists.js'
import { nameKey } from './names.js'
import { findPrices } from './prices.js'
import type { BriefCard } from './catalog.js'
import type { Game } from './schema.js'

/*
 * What two friends could trade. Of the friend it uses nothing but the lists they let the user see;
 * the user's own collection counts too, since only the user gets to see this.
 */

type Wanted = { cardId: string | null; cardName: string; foil: boolean; quantity: number }
/** [listed] when it is on a trade list, rather than just in the collection. */
type Offered = Wanted & { listed: boolean }

const keyOf = (card: Wanted) => `${card.foil} ${card.cardId ?? nameKey(card.cardName)}`

/** Adds up the copies of a card that is on several lists. */
function merge<T extends Wanted>(cards: T[]): T[] {
  const merged = new Map<string, T>()
  for (const card of cards) {
    const same = merged.get(keyOf(card))
    merged.set(keyOf(card), same ? { ...same, quantity: same.quantity + card.quantity } : card)
  }
  return [...merged.values()]
}

/** What someone could give away: the cards of their trade lists, and those of their collection. */
function offers(tradeLists: Wanted[], collection: { card: BriefCard; quantity: number; foil: boolean }[]): Offered[] {
  const listed = merge(tradeLists)
  const anyVersion = new Set(listed.filter((c) => c.cardId === null && !c.foil).map((c) => nameKey(c.cardName)))
  const byKey = new Map(listed.map((card) => [keyOf(card), { ...card, listed: true }]))
  const owned = collection.map(({ card, quantity, foil }): Offered => {
    const own = { cardId: card.id, cardName: card.name, foil, quantity }
    const onList = byKey.get(keyOf(own))
    byKey.delete(keyOf(own))
    return { ...own, quantity: Math.max(quantity, onList?.quantity ?? 0), listed: onList !== undefined || (!foil && anyVersion.has(nameKey(card.name))) }
  })
  // "Any version" on a trade list means the versions they have.
  const ownedNames = new Set(owned.filter((c) => !c.foil).map((c) => nameKey(c.cardName)))
  const rest = [...byKey.values()].filter((c) => c.cardId !== null || c.foil || !ownedNames.has(nameKey(c.cardName)))
  return [...owned, ...rest]
}

type Match = Offered & {
  /** Copies to start with: of cards on a trade list, no more in all versions together than are wanted. */
  suggested: number
}

/** The [offered] cards that somebody wants, in the number that can change hands. */
export function matches(offered: Offered[], wanted: Wanted[]): Match[] {
  const byName = Map.groupBy(merge(wanted), (c) => nameKey(c.cardName))
  const open = new Map([...byName.values()].flat().map((want) => [want, want.quantity]))
  return offered.flatMap((offer) => {
    const wants = (byName.get(nameKey(offer.cardName)) ?? [])
      .filter((want) => want.foil === offer.foil && (want.cardId === null || offer.cardId === null || want.cardId === offer.cardId))
      // Any version can still be met by another card.
      .sort((a, b) => Number(a.cardId === null) - Number(b.cardId === null))
    const quantity = Math.min(offer.quantity, wants.reduce((sum, w) => sum + w.quantity, 0))
    if (quantity === 0) return []
    let suggested = 0
    for (const want of offer.listed ? wants : []) {
      const copies = Math.min(open.get(want)!, quantity - suggested)
      open.set(want, open.get(want)! - copies)
      suggested += copies
    }
    return [{ ...offer, quantity, suggested }]
  })
}

/** The cards with what they cost and look like. [ownerId] is whose custom decks they may come from. */
async function describe(ownerId: string, game: Game, cards: Match[]) {
  const [rows, prices] = await Promise.all([
    cardsById(ownerId, cards.flatMap((c) => c.cardId ?? [])),
    findPrices(game, cards.map(({ cardId, cardName: name, foil }) => ({ cardId, name, foil }))),
  ])
  const setName = await setNames(ownerId, rows.values())
  return cards
    .map((card, i) => {
      const row = card.cardId ? rows.get(card.cardId) : undefined
      /** The printing; null for any version. */
      return { ...card, price: prices[i]!, card: row ? { ...row, ...setName(row.setId) } : null }
    })
    .sort((a, b) => Number(b.listed) - Number(a.listed) || a.cardName.localeCompare(b.cardName) || (a.cardId ?? '').localeCompare(b.cardId ?? ''))
}

/** What [userId] has that the friend wants, and what the friend offers that [userId] wants. */
export async function trade(userId: string, friendId: string, game: Game) {
  const [mine, theirs, owned] = await Promise.all([
    listedCards(userId, await readItems(userId, 'card_list'), game),
    listedCards(friendId, await visibleLists(friendId, userId), game),
    readItems(userId, 'collection'),
  ])
  const cards = await briefCardsById(userId, [...owned.keys()])
  const collection = [...cards.values()].filter((c) => c.game === game).flatMap((card) => {
    const { quantity, foilQuantity } = owned.get(card.id)!
    return [
      { card, quantity: quantity - foilQuantity, foil: false },
      { card, quantity: foilQuantity, foil: true },
    ].filter((copies) => copies.quantity > 0)
  })
  const [give, get] = await Promise.all([
    describe(userId, game, matches(offers(mine.trade, collection), theirs.want)),
    describe(friendId, game, matches(offers(theirs.trade, []), mine.want)),
  ])
  return { give, get }
}
