import { randomBytes } from 'node:crypto'
import { HTTPException } from 'hono/http-exception'
import type { Tx } from './db.js'
import { type Change, collected, collectionChanges, type ItemData, listCardKey, mutateItems, plainCopies, readItems } from './items.js'
import { customCards } from './lists.js'
import { nameKey, parseDecklist } from './names.js'
import type { CardRow, Game } from './schema.js'

/*
 * Decks that users typed in. The cards belong to the deck and go by their place in it, and versions of
 * the Android app up to 1.31 take it that a deck never changes. So a changed deck is a new one that
 * takes the place of the old.
 */

type Deck = ItemData<'custom_precon'>
type Typed = { game: Game; name: string; category: string; releaseYear: number; decklist: string }

function deckFrom({ game, name, category, releaseYear, decklist }: Typed): { id: string; deck: Deck } {
  const cards = parseDecklist(decklist)
  if (cards.length === 0) throw new HTTPException(400, { message: 'Add at least one card to the decklist.' })
  if (cards.length > 2000) throw new HTTPException(400, { message: 'That decklist is too long.' })
  const shortId = randomBytes(4).toString('hex')
  return {
    id: `precon:custom:${shortId}`,
    deck: {
      setId: `custom:${game === 'MTG' ? 'mtg' : 'ygo'}:${shortId}`,
      name,
      game,
      category: category || 'Custom Precon',
      releaseYear,
      setCode: `PRE-${shortId}`.toUpperCase().slice(0, 8),
      description: `Custom preconstructed deck (${cards.reduce((n, card) => n + card.quantity, 0)} cards).`,
      cards,
    },
  }
}

/** The changes that add a copy of a deck with all its cards, or take one out. */
export async function ownedPreconChanges(
  tx: Tx,
  userId: string,
  preconId: string,
  deck: { card: CardRow; quantity: number }[],
  delta: 1 | -1,
): Promise<Change[]> {
  const count = (await readItems(userId, 'precon_owned', { keys: [preconId], tx })).get(preconId)?.count ?? 0
  if (count + delta < 0) return []
  return [
    { kind: 'precon_owned', key: preconId, data: count + delta > 0 ? { count: count + delta } : null },
    ...(await collectionChanges(tx, userId, new Map(deck.map((d) => [d.card.id, plainCopies(d.quantity * delta)])))),
  ]
}

export async function addCustomPrecon(userId: string, typed: Typed, addToCollection: boolean) {
  const { id, deck } = deckFrom(typed)
  await mutateItems(userId, async (tx) => [
    { kind: 'custom_precon', key: id, data: deck },
    ...(addToCollection ? await ownedPreconChanges(tx, userId, id, customCards(deck), 1) : []),
  ])
  return id
}

/** Everything of the user that is about the deck and its cards, and the changes that remove it all. */
async function traces(tx: Tx, userId: string, id: string, deck: Deck) {
  const isOfDeck = (cardId: string | null) => cardId?.startsWith(`${deck.setId}:`) ?? false
  const owned = await readItems(userId, 'collection', { tx })
  const favorites = await readItems(userId, 'fav_card', { tx })
  const listed = await readItems(userId, 'list_card', { tx })
  const copies = await readItems(userId, 'precon_owned', { keys: [id], tx })
  const isFavorite = await readItems(userId, 'fav_precon', { keys: [id], tx })
  const found = {
    owned: new Map([...owned].filter(([key]) => isOfDeck(key))),
    favorites: new Set([...favorites.keys()].filter(isOfDeck)),
    listed: new Map([...listed].filter(([, card]) => isOfDeck(card.cardId))),
    copies: copies.get(id)?.count ?? 0,
    isFavorite: isFavorite.has(id),
  }
  const gone = (kind: Change['kind'], keys: Iterable<string>) => [...keys].map((key): Change => ({ kind, key, data: null }))
  const removal = [
    ...gone('custom_precon', [id]),
    ...gone('collection', found.owned.keys()),
    ...gone('fav_card', found.favorites),
    ...gone('list_card', found.listed.keys()),
    ...gone('precon_owned', copies.keys()),
    ...gone('fav_precon', isFavorite.keys()),
  ]
  return { ...found, removal }
}

/** False if the user has no such deck. */
export async function deleteCustomPrecon(userId: string, id: string): Promise<boolean> {
  let found = false
  await mutateItems(userId, async (tx) => {
    const deck = (await readItems(userId, 'custom_precon', { keys: [id], tx })).get(id)
    if (!deck) return []
    found = true
    return (await traces(tx, userId, id, deck)).removal
  })
  return found
}

/** Puts a deck in the place of [oldId], with the copies, stars and list entries of the cards in both. Nothing if the user has no such deck. */
export async function replaceCustomPrecon(userId: string, oldId: string, typed: Typed): Promise<string | undefined> {
  const { id, deck } = deckFrom(typed)
  let found = false
  await mutateItems(userId, async (tx) => {
    const old = (await readItems(userId, 'custom_precon', { keys: [oldId], tx })).get(oldId)
    if (!old) return []
    found = true
    const { owned, favorites, listed, copies, isFavorite, removal } = await traces(tx, userId, oldId, old)
    // The same name can be on several lines, which then follow each other.
    const before = Map.groupBy(customCards(old), ({ card }) => nameKey(card.name))
    const newIds = new Map<string, string>()
    const cards = customCards(deck).map(({ card, quantity }) => {
      const same = before.get(nameKey(card.name))?.shift()
      if (same) newIds.set(same.card.id, card.id)
      const had = same && owned.get(same.card.id)
      // Someone may have more or fewer than the decks they own hold; that difference stays.
      const count = (had?.quantity ?? 0) + copies * (quantity - (same?.quantity ?? 0))
      return { key: card.id, data: collected(count, had?.foilQuantity ?? 0, had?.updatedAt) }
    })
    return [
      ...removal,
      { kind: 'custom_precon', key: id, data: deck },
      ...cards.flatMap(({ key, data }): Change[] => (data ? [{ kind: 'collection', key, data }] : [])),
      ...(copies > 0 ? [{ kind: 'precon_owned' as const, key: id, data: { count: copies } }] : []),
      ...(isFavorite ? [{ kind: 'fav_precon' as const, key: id, data: {} }] : []),
      ...[...favorites].flatMap((card): Change[] => (newIds.has(card) ? [{ kind: 'fav_card', key: newIds.get(card)!, data: {} }] : [])),
      ...[...listed.values()].flatMap((entry): Change[] => {
        const cardId = newIds.get(entry.cardId!)
        return cardId ? [{ kind: 'list_card', key: listCardKey(entry.listId, entry.foil, cardId), data: { ...entry, entryKey: cardId, cardId } }] : []
      }),
    ]
  })
  return found ? id : undefined
}
