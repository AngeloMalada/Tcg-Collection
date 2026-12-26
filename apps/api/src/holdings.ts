import type { ItemData } from './items.js'
import { type CardPrice, findPrices } from './prices.js'
import type { Game } from './schema.js'

/*
 * What the copies in a collection cost. Foil copies have a price of their own; the others share one.
 */

type Entry = Pick<ItemData<'collection'>, 'quantity' | 'foilQuantity'>

export type Held<C> = {
  card: C
  /** All copies. */
  quantity: number
  /** Those that are foil. */
  foil: number
  /** Of a copy that is not foil. */
  price: CardPrice | null
  /** Of a foil copy; null too when there is none. */
  foilPrice: CardPrice | null
}

/** The [cards] of a game as [owned], with their prices. */
export async function findHeld<C extends { id: string; name: string }>(game: Game, cards: C[], owned: Map<string, Entry>): Promise<Held<C>[]> {
  const foils = cards.filter((card) => owned.get(card.id)!.foilQuantity > 0)
  const wanted = (of: C[], foil: boolean) => of.map(({ id, name }) => ({ cardId: id, name, foil }))
  const prices = await findPrices(game, [...wanted(cards, false), ...wanted(foils, true)])
  const foilPrices = new Map(foils.map((card, i) => [card.id, prices[cards.length + i]!]))
  return cards.map((card, i) => {
    const { quantity, foilQuantity } = owned.get(card.id)!
    return { card, quantity, foil: foilQuantity, price: prices[i]!, foilPrice: foilPrices.get(card.id) ?? null }
  })
}

/** The copies that share a price, each kind under a key of its own. */
export const kindsOf = ({ card, quantity, foil, price, foilPrice }: Held<{ id: string }>) =>
  [
    { key: card.id, copies: quantity - foil, price },
    { key: `foil ${card.id}`, copies: foil, price: foilPrice },
  ].filter((kind) => kind.copies > 0)

export function worthOf(held: Held<{ id: string }>) {
  const priced = kindsOf(held).flatMap(({ copies, price }) => (price ? [{ copies, amount: price.amount }] : []))
  const copies = priced.reduce((sum, p) => sum + p.copies, 0)
  const worth = priced.reduce((sum, p) => sum + p.copies * p.amount, 0)
  return { worth, unpriced: held.quantity - copies, /** What one of the copies is worth on average. */ each: copies > 0 ? worth / copies : undefined }
}

/** What to show as the price of the card: that of the foil copies when there are no others. */
export const shownPrice = ({ quantity, foil, price, foilPrice }: Held<unknown>) => (foil > 0 && foil === quantity ? foilPrice : price)
