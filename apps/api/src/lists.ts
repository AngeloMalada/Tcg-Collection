import { and, asc, eq, inArray, isNotNull, ne, not, sql } from 'drizzle-orm'
import { isBlockedFor } from './blocks.js'
import * as catalog from './catalog.js'
import { db } from './db.js'
import { type ItemData, type ItemKind, readItems } from './items.js'
import { countBy, nameKey } from './names.js'
import { findPrices } from './prices.js'
import { type CardRow, type Game, listFollows, listShares, userItems, users } from './schema.js'

/*
 * Card lists. The lists and their cards are user items (items.ts), so devices sync them like the
 * rest; this is what turns them into something other people can look at.
 */

type List = { id: string; owner: string; ownerId: string } & ItemData<'card_list'>

const dataOf = <K extends ItemKind>(_: K) => sql<ItemData<K>>`${userItems.data}`

async function findLists(ids: string[]): Promise<List[]> {
  if (ids.length === 0) return []
  const rows = await db
    .select({ id: userItems.key, ownerId: users.id, owner: users.username, data: dataOf('card_list') })
    .from(userItems)
    .innerJoin(users, eq(users.id, userItems.userId))
    .where(and(eq(userItems.kind, 'card_list'), inArray(userItems.key, ids), isNotNull(userItems.data)))
  return rows.map(({ data, ...row }) => ({ ...data, ...row }))
}

/** The cards on these [lists] of one user, by the list's id. Lists of missing cards leave out what the user has by now. */
async function cardsOnLists(userId: string, lists: Map<string, Pick<List, 'game' | 'missingOnly'>>) {
  const games = new Set([...lists.values()].filter((l) => l.missingOnly).map((l) => l.game))
  const [cards, ...owned] = await Promise.all([
    readItems(userId, 'list_card'),
    ...[...games].map(async (game) => [game, await ownedByName(userId, game)] as const),
  ])
  const ownedIn = new Map(owned)
  return [...cards.values()].flatMap((card) => {
    const list = lists.get(card.listId)
    if (!list) return []
    if (!followsCollection(list, card)) return [card]
    const quantity = card.quantity - (ownedIn.get(list.game)!.get(nameKey(card.cardName)) ?? 0)
    return quantity > 0 ? [{ ...card, quantity }] : []
  })
}

/** The cards that are on the user's want lists, each with its game. */
export async function wantedCards(userId: string) {
  const lists = new Map([...(await readItems(userId, 'card_list'))].filter(([, list]) => list.type === 'WANT'))
  return (await cardsOnLists(userId, lists)).map((card) => ({ ...card, game: lists.get(card.listId)!.game }))
}

/** Those of the user's lists that [viewerId] may see, by id. */
export async function visibleLists(ownerId: string, viewerId: string) {
  const [lists, shares] = await Promise.all([
    readItems(ownerId, 'card_list'),
    db.select().from(listShares).where(eq(listShares.userId, viewerId)),
  ])
  const shared = new Set(shares.map((s) => s.listId))
  return new Map([...lists].filter(([id, list]) => list.public || shared.has(id)))
}

/** What is on the want and on the trade lists for a game among [lists]. */
export async function listedCards(ownerId: string, lists: Awaited<ReturnType<typeof visibleLists>>, game: Game) {
  const cards = await cardsOnLists(ownerId, new Map([...lists].filter(([, list]) => list.game === game)))
  const on = (type: 'WANT' | 'TRADE') => cards.filter((card) => lists.get(card.listId)!.type === type)
  return { want: on('WANT'), trade: on('TRADE') }
}

/** Whether the copies the user has count towards this card on the list. */
export const followsCollection = (
  list: Pick<List, 'missingOnly'>,
  card: Pick<ItemData<'list_card'>, 'cardId' | 'foil'>,
) => list.missingOnly === true && card.cardId === null && !card.foil

/** Copies on each of [lists], by list id. */
async function countCards(lists: List[]): Promise<Map<string, number>> {
  const missing = Map.groupBy(
    lists.filter((l) => l.missingOnly),
    (l) => l.ownerId,
  )
  const [stored, ...counted] = await Promise.all([
    countStoredCards(lists.filter((l) => !l.missingOnly)),
    ...[...missing].map(async ([ownerId, own]) => {
      const cards = await cardsOnLists(ownerId, new Map(own.map((l) => [l.id, l])))
      return own.map((l) => {
        const onList = cards.filter((c) => c.listId === l.id)
        return [l.id, onList.reduce((n, c) => n + c.quantity, 0)] as const
      })
    }),
  ])
  return new Map([...stored, ...counted.flat()])
}

async function countStoredCards(lists: { id: string; ownerId: string }[]): Promise<Map<string, number>> {
  if (lists.length === 0) return new Map()
  const listId = sql<string>`${userItems.data}->>'listId'`
  const rows = await db
    .select({ listId, cards: sql`sum((${userItems.data}->>'quantity')::int)`.mapWith(Number) })
    .from(userItems)
    .where(
      and(
        inArray(userItems.userId, [...new Set(lists.map((l) => l.ownerId))]),
        eq(userItems.kind, 'list_card'),
        isNotNull(userItems.data),
        inArray(
          listId,
          lists.map((l) => l.id),
        ),
      ),
    )
    .groupBy(sql`1`)
  return new Map(rows.map((r) => [r.listId, r.cards]))
}

const summary = ({ id, name, game, type, public: isPublic, owner }: List, cards: Map<string, number>) => ({
  id,
  name,
  game,
  type,
  public: isPublic,
  owner,
  cards: cards.get(id) ?? 0,
})

/** The user's own lists for a game, oldest first. */
export async function ownLists(user: { id: string; username: string }, game: Game) {
  const lists = [...(await readItems(user.id, 'card_list'))]
    .filter(([, l]) => l.game === game)
    .sort(([, a], [, b]) => a.createdAt - b.createdAt || b.type.localeCompare(a.type))
    .map(([id, l]) => ({ ...l, id, owner: user.username, ownerId: user.id }))
  const cards = await countCards(lists)
  return lists.map((l) => summary(l, cards))
}

/** The lists of a friend that the user may see, for both games. */
export async function listsOfFriend(friend: { id: string; username: string }, userId: string) {
  const lists = [...(await visibleLists(friend.id, userId))]
    .map(([id, l]) => ({ ...l, id, owner: friend.username, ownerId: friend.id }))
    .sort((a, b) => a.game.localeCompare(b.game) || a.name.localeCompare(b.name))
  const cards = await countCards(lists)
  return lists.map((l) => summary(l, cards))
}

/** Those lists of somebody that anyone may see: what they trade first, then what they want. */
export async function publicListsOf(owner: { id: string; username: string }) {
  const order = ['TRADE', 'WANT', 'OTHER']
  const lists = [...(await readItems(owner.id, 'card_list'))]
    .filter(([, l]) => l.public)
    .map(([id, l]) => ({ ...l, id, owner: owner.username, ownerId: owner.id }))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.name.localeCompare(b.name))
  const cards = await countCards(lists)
  return lists.map((l) => summary(l, cards))
}

/** Lists of other people: those the user follows, and those only shared with them so far. */
export async function othersLists(userId: string) {
  const [follows, shares] = await Promise.all([
    db.select().from(listFollows).where(eq(listFollows.userId, userId)),
    db.select().from(listShares).where(eq(listShares.userId, userId)),
  ])
  const followed = new Set(follows.map((f) => f.listId))
  const shared = new Set(shares.map((s) => s.listId))
  // A followed list that has become private is left out until it is shared again.
  const lists = (await findLists([...new Set([...followed, ...shared])]))
    .filter((l) => l.public || shared.has(l.id))
    .sort((a, b) => a.owner.localeCompare(b.owner) || a.name.localeCompare(b.name))
  const cards = await countCards(lists)
  const summaries = lists.map((l) => summary(l, cards))
  return {
    following: summaries.filter((l) => followed.has(l.id)),
    shared: summaries.filter((l) => !followed.has(l.id) && !l.public),
  }
}

/** The list [id] if [userId], or nobody in particular, may see it. */
export async function openList(id: string, userId: string | undefined): Promise<List | 'missing' | 'private'> {
  const [list] = await findLists([id])
  if (!list) return 'missing'
  if (list.public || list.ownerId === userId) return list
  if (!userId) return 'private'
  const [share] = await db
    .select()
    .from(listShares)
    .where(and(eq(listShares.listId, id), eq(listShares.userId, userId)))
  return share ? list : 'private'
}

export async function follow(listId: string, userId: string) {
  await db.insert(listFollows).values({ listId, userId }).onConflictDoNothing()
}

export async function unfollow(listId: string, userId: string) {
  await db.delete(listFollows).where(and(eq(listFollows.listId, listId), eq(listFollows.userId, userId)))
}

/** The usernames a list is shared with. */
export async function sharedWith(listId: string): Promise<string[]> {
  const rows = await db
    .select({ username: users.username })
    .from(listShares)
    .innerJoin(users, eq(users.id, listShares.userId))
    .where(eq(listShares.listId, listId))
    .orderBy(asc(users.username))
  return rows.map((r) => r.username)
}

/** Lets exactly [usernames] see a private list. Names nobody has are ignored. */
export async function shareWith(listId: string, ownerId: string, usernames: string[]) {
  await db.transaction(async (tx) => {
    await tx.delete(listShares).where(eq(listShares.listId, listId))
    if (usernames.length === 0) return
    const people = await tx
      .select({ userId: users.id })
      .from(users)
      .where(and(inArray(users.username, usernames), ne(users.id, ownerId), not(isBlockedFor(ownerId))))
    if (people.length > 0) await tx.insert(listShares).values(people.map((p) => ({ listId, ...p })))
  })
}

/** So that nobody can leaf through everyone's names. A shorter one has to be typed in full. */
const SHORTEST_QUERY = 3

/** Other users whose name contains [query], those starting with it first. */
export async function findPeople(userId: string, query: string): Promise<string[]> {
  if (!query) return []
  const at = sql`position(${query.toLowerCase()} in ${users.username})`
  const rows = await db
    .select({ username: users.username })
    .from(users)
    .where(and(ne(users.id, userId), query.length < SHORTEST_QUERY ? eq(users.username, query.toLowerCase()) : sql`${at} > 0`, not(isBlockedFor(userId))))
    .orderBy(at, asc(users.username))
    .limit(20)
  return rows.map((r) => r.username)
}

/** Cards by id, including those of the user's own custom decks. The Android app cannot do without their text. */
export const cardsById = (userId: string, ids: string[]) => withCustomCards(userId, ids, catalog.getCards)
/** The same without their text, for a whole collection. */
export const briefCardsById = (userId: string, ids: string[]) => withCustomCards(userId, ids, catalog.getBriefCards)

async function withCustomCards<C extends catalog.BriefCard>(
  userId: string,
  ids: string[],
  find: (ids: string[]) => Promise<Map<string, C>>,
): Promise<Map<string, C | CardRow>> {
  const cards = new Map<string, C | CardRow>(await find(ids.filter((id) => !id.startsWith('custom:'))))
  if (ids.some((id) => id.startsWith('custom:'))) {
    for (const deck of (await readItems(userId, 'custom_precon')).values()) {
      for (const { card } of customCards(deck)) cards.set(card.id, card)
    }
  }
  return cards
}

export function customCards(deck: ItemData<'custom_precon'>): { card: CardRow; quantity: number }[] {
  return deck.cards.map(({ name, quantity }, i) => ({
    quantity,
    card: {
      id: `${deck.setId}:${i + 1}`,
      setId: deck.setId,
      game: deck.game,
      name,
      collectorNumber: String(i + 1).padStart(3, '0'),
      rarity: 'Precon',
      cardType: 'Custom deck card',
      manaOrStats: `x${quantity} in deck`,
      description: `Included in ${deck.name} (${deck.category}).`,
      imageUrl: null,
      product: null,
      copies: 1,
    },
  }))
}

/** What the sets of [cards] are called, including the user's own custom decks. */
export async function setNames(userId: string, cards: Iterable<{ setId: string }>) {
  const ids = [...new Set([...cards].map((card) => card.setId))]
  const [sets, decks] = await Promise.all([
    catalog.setsById(ids),
    ids.some((id) => id.startsWith('custom:')) ? readItems(userId, 'custom_precon') : new Map<string, ItemData<'custom_precon'>>(),
  ])
  const names = new Map(sets.map((s) => [s.id, { setName: s.name, setCode: s.code }]))
  for (const deck of decks.values()) names.set(deck.setId, { setName: deck.name, setCode: deck.setCode })
  return (setId: string) => {
    const code = setId.slice(setId.lastIndexOf(':') + 1).toUpperCase()
    return names.get(setId) ?? { setName: code, setCode: code }
  }
}

/** What the user has of a card: owned copies, how many of them are foil, and whether it is a favourite. */
export async function cardStates(userId: string, ids?: string[]) {
  const [owned, favorites] = await Promise.all([
    readItems(userId, 'collection', { keys: ids }),
    readItems(userId, 'fav_card', { keys: ids }),
  ])
  return (id: string) => ({
    quantity: owned.get(id)?.quantity ?? 0,
    foilQuantity: owned.get(id)?.foilQuantity ?? 0,
    favorite: favorites.has(id),
  })
}

/** The user's copies of each card, of any version. Look names up with [nameKey]. */
export async function ownedByName(userId: string, game: Game) {
  const owned = await readItems(userId, 'collection')
  const cards = await briefCardsById(userId, [...owned.keys()])
  return countBy(
    [...cards.values()].filter((card) => card.game === game),
    (card) => card.name,
    (card) => owned.get(card.id)?.quantity ?? 0,
  )
}

/** What the viewer has of the cards on a list, by card name where any printing counts. */
async function viewerState(userId: string, game: Game) {
  const lists = await readItems(userId, 'card_list')
  const [owned, listCards, stateOf] = await Promise.all([
    ownedByName(userId, game),
    cardsOnLists(userId, lists),
    cardStates(userId),
  ])
  const listed = (type: 'WANT' | 'TRADE') =>
    countBy(
      listCards.filter((c) => {
        const list = lists.get(c.listId)
        return list?.game === game && list.type === type
      }),
      (c) => c.cardName,
      (c) => c.quantity,
    )
  return {
    stateOf,
    owned,
    want: listed('WANT'),
    trade: listed('TRADE'),
  }
}

/** The cards on a list, by name, with what [viewerId] owns, wants and trades of them. */
export async function listEntries(list: List, viewerId: string | undefined) {
  const entries = await cardsOnLists(list.ownerId, new Map([[list.id, list]]))
  const [cards, printings, viewer, prices] = await Promise.all([
    cardsById(
      list.ownerId,
      entries.flatMap((e) => e.cardId ?? []),
    ),
    catalog.getCardsByName(
      list.game,
      entries.filter((e) => !e.cardId).map((e) => e.cardName),
    ),
    viewerId ? viewerState(viewerId, list.game) : undefined,
    findPrices(
      list.game,
      entries.map(({ cardId, cardName: name, foil }) => ({ cardId, name, foil })),
    ),
  ])
  const setName = await setNames(list.ownerId, cards.values())
  const images = new Map(printings.filter((p) => p.imageUrl).map((p) => [nameKey(p.name), p.imageUrl]))
  return entries
    .map(({ entryKey, foil, cardId, cardName, quantity }, i) => {
      const row = cardId ? cards.get(cardId) : undefined
      const name = nameKey(cardName)
      return {
        entryKey,
        foil,
        cardId,
        cardName,
        quantity,
        imageUrl: cardId ? (row?.imageUrl ?? null) : (images.get(name) ?? null),
        price: prices[i]!,
        /** The printing on the list, or null for any version. */
        card: row
          ? { ...row, ...setName(row.setId), ...(viewer?.stateOf(row.id) ?? { quantity: 0, foilQuantity: 0, favorite: false }) }
          : null,
        /** What the viewer has: copies of this printing, copies of any printing, and on their own lists. */
        ownedPrinting: cardId ? (viewer?.stateOf(cardId).quantity ?? 0) : null,
        owned: viewer?.owned.get(name) ?? 0,
        want: viewer?.want.get(name) ?? 0,
        trade: viewer?.trade.get(name) ?? 0,
      }
    })
    .sort(
      (a, b) =>
        a.cardName.localeCompare(b.cardName) ||
        Number(a.cardId !== null) - Number(b.cardId !== null) ||
        (a.card?.setCode ?? '').localeCompare(b.card?.setCode ?? '') ||
        Number(a.foil) - Number(b.foil),
    )
}

export async function isFollowing(listId: string, userId: string) {
  const [row] = await db
    .select()
    .from(listFollows)
    .where(and(eq(listFollows.listId, listId), eq(listFollows.userId, userId)))
  return row !== undefined
}
