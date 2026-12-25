import { createHash } from 'node:crypto'
import { and, eq, gt, inArray, isNotNull, lte, ne, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { db, type Tx } from './db.js'
import { listFollows, listShares, userItems, users } from './schema.js'

const game = z.enum(['YUGIOH', 'MTG'])
const quantity = z.number().int().min(0).max(1_000_000)
const text = z.string().max(500)
const flag = z.object({})

/** A list as its owner sets it up. Lists of type OTHER are neither wanted nor on offer. */
export const listSettings = z.object({
  name: z.string().trim().min(1, 'Give the list a name.').max(60, 'List names have at most 60 characters.'),
  game,
  type: z.enum(['WANT', 'TRADE', 'OTHER']),
  /** Anyone may see a public list; a private one only its owner and the people in list_shares. */
  public: z.boolean(),
})

/** The payload of each kind of user item. The Android app mirrors these in sync/SyncItems.kt. */
export const itemData = {
  /** key: card id */
  collection: z.object({ quantity, foilQuantity: quantity, updatedAt: z.number().int() }),
  /** key: the list's id, a UUID */
  card_list: listSettings.extend({
    createdAt: z.number().int(),
    /** Its any-version cards say how many the owner needs in all; it shows the ones they still lack. See cardsOnLists(). */
    missingOnly: z.boolean().optional(),
  }),
  /** key: `${listId}|${foil}|${entryKey}` */
  list_card: z.object({
    listId: z.uuid(),
    entryKey: text,
    foil: z.boolean(),
    /** Null means any version of the card. */
    cardId: text.nullable(),
    cardName: text,
    quantity,
    updatedAt: z.number().int(),
  }),
  /**
   * What Android app versions up to 1.3.1 send: a card on the user's only want or trade list. Kept
   * as a card of the list that took its place, see fromLegacyList().
   */
  list: z.object({
    entryKey: text,
    listType: z.enum(['WANT', 'TRADE']),
    foil: z.boolean(),
    cardId: text.nullable(),
    cardName: text,
    game,
    quantity,
    updatedAt: z.number().int(),
  }),
  /** key: set / precon / card id */
  fav_set: flag,
  fav_precon: flag,
  fav_card: flag,
  /** key: precon id */
  precon_owned: z.object({ count: quantity }),
  /** key: precon id. A deck the user typed in; its cards exist only here. */
  custom_precon: z.object({
    setId: text,
    name: text,
    game,
    category: text,
    releaseYear: z.number().int(),
    setCode: text,
    description: z.string().max(2000),
    cards: z.array(z.object({ name: text, quantity })).max(2000),
  }),
}

export type ItemKind = keyof typeof itemData
export type ItemData<K extends ItemKind> = z.infer<(typeof itemData)[K]>

const key = z.string().min(1).max(600)
const change = <K extends ItemKind, S extends z.ZodType>(kind: K, data: S) =>
  z.object({ kind: z.literal(kind), key, data: data.nullable() })

export const changeSchema = z.discriminatedUnion('kind', [
  change('collection', itemData.collection),
  z.object({ kind: z.literal('card_list'), key: z.uuid(), data: itemData.card_list.nullable() }),
  change('list_card', itemData.list_card),
  change('list', itemData.list),
  change('fav_set', itemData.fav_set),
  change('fav_precon', itemData.fav_precon),
  change('fav_card', itemData.fav_card),
  change('precon_owned', itemData.precon_owned),
  change('custom_precon', itemData.custom_precon),
])
export type Change = { kind: ItemKind; key: string; data: unknown }

export const listCardKey = (listId: string, foil: boolean, entryKey: string) => `${listId}|${foil}|${entryKey}`

/** The place on a list of any version of a card. */
export const anyVersionKey = (game: string, name: string) => `any:${game}:${name.toLowerCase()}`

/** The list that took the place of the want or trade list of [game]. */
export function legacyListId(userId: string, listType: string, game: string) {
  const hash = createHash('md5').update(`${userId}:${listType}:${game}`).digest('hex')
  return hash.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/** Turns changes from old app versions into changes to the lists that took the place of theirs. */
async function fromLegacyList(tx: Tx, userId: string, changes: Change[]): Promise<Change[]> {
  const legacy = changes.filter((c) => c.kind === 'list')
  if (legacy.length === 0) return changes
  const lists = await readItems(userId, 'card_list', { tx })
  const created = new Map<string, Change>()
  const cards = legacy.flatMap(({ key, data }): Change[] => {
    const [listType, foil, ...rest] = key.split('|') as [string, string, ...string[]]
    const entryKey = rest.join('|')
    if (!data) {
      // A removal does not say which game it was for.
      return game.options.map((g) => ({
        kind: 'list_card',
        key: listCardKey(legacyListId(userId, listType, g), foil === 'true', entryKey),
        data: null,
      }))
    }
    const { listType: type, game: ofGame, ...card } = data as ItemData<'list'>
    const listId = legacyListId(userId, type, ofGame)
    if (!lists.has(listId)) {
      const name = type === 'WANT' ? 'Want list' : 'Trade list'
      created.set(listId, {
        kind: 'card_list',
        key: listId,
        data: { name, game: ofGame, type, public: false, createdAt: 0 },
      })
    }
    return [{ kind: 'list_card', key: listCardKey(listId, card.foil, card.entryKey), data: { ...card, listId } }]
  })
  return [...changes.filter((c) => c.kind !== 'list'), ...created.values(), ...cards]
}

/** Keeps users from taking over each other's lists, and cleans up after deleted ones. */
async function checkLists(tx: Tx, userId: string, changes: Change[]) {
  const lists = changes.filter((c) => c.kind === 'card_list')
  if (lists.length === 0) return
  const [taken] = await tx
    .select({ key: userItems.key })
    .from(userItems)
    .where(
      and(
        eq(userItems.kind, 'card_list'),
        ne(userItems.userId, userId),
        inArray(
          userItems.key,
          lists.map((c) => c.key),
        ),
      ),
    )
    .limit(1)
  if (taken) throw new HTTPException(409, { message: 'That list belongs to someone else.' })
  const deleted = lists.filter((c) => !c.data).map((c) => c.key)
  if (deleted.length === 0) return
  await tx.delete(listShares).where(inArray(listShares.listId, deleted))
  await tx.delete(listFollows).where(inArray(listFollows.listId, deleted))
}

/** Writes [changes] under a new rev. Locks the user row, so a user's writes happen one at a time. */
export async function writeItems(tx: Tx, userId: string, changes: Change[]): Promise<number> {
  const [user] = await tx
    .update(users)
    .set({ rev: sql`${users.rev} + 1` })
    .where(eq(users.id, userId))
    .returning({ rev: users.rev })
  const rev = user!.rev
  await checkLists(tx, userId, changes)
  // The last change to a key wins; one INSERT may not touch the same row twice.
  const unique = [...new Map(changes.map((c) => [`${c.kind}|${c.key}`, c])).values()]
  for (let i = 0; i < unique.length; i += 1000) {
    await tx
      .insert(userItems)
      .values(unique.slice(i, i + 1000).map((c) => ({ userId, rev, kind: c.kind, key: c.key, data: c.data })))
      .onConflictDoUpdate({
        target: [userItems.userId, userItems.kind, userItems.key],
        set: { data: sql`excluded.data`, rev: sql`excluded.rev` },
      })
  }
  return rev
}

/** Stores a device's changes and returns everything that changed elsewhere after [since]. */
export async function syncItems(userId: string, since: number, changes: Change[]) {
  return db.transaction(async (tx) => {
    let rev: number
    if (changes.length > 0) {
      rev = await writeItems(tx, userId, await fromLegacyList(tx, userId, changes))
    } else {
      const [user] = await tx.select({ rev: users.rev }).from(users).where(eq(users.id, userId))
      rev = user!.rev
    }
    const items = await tx
      .select({ kind: userItems.kind, key: userItems.key, data: userItems.data })
      .from(userItems)
      .where(
        and(
          eq(userItems.userId, userId),
          gt(userItems.rev, since),
          lte(userItems.rev, rev),
          changes.length > 0 ? ne(userItems.rev, rev) : undefined, // the device already has its own changes
          since === 0 ? isNotNull(userItems.data) : undefined, // a new device has nothing to delete
        ),
      )
    return { rev, items }
  })
}

/** Current data of a user's items of one kind, by key, optionally limited to some keys. */
export async function readItems<K extends ItemKind>(
  userId: string,
  kind: K,
  options: { keys?: string[]; tx?: Tx | typeof db } = {},
): Promise<Map<string, ItemData<K>>> {
  if (options.keys?.length === 0) return new Map()
  const rows = await (options.tx ?? db)
    .select({ key: userItems.key, data: userItems.data })
    .from(userItems)
    .where(
      and(
        eq(userItems.userId, userId),
        eq(userItems.kind, kind),
        isNotNull(userItems.data),
        options.keys ? inArray(userItems.key, options.keys) : undefined,
      ),
    )
  return new Map(rows.map((r) => [r.key, r.data as ItemData<K>]))
}

/**
 * Read-modify-write: [compute] reads through `tx` and returns the changes to store. The user row
 * is locked first so two quick taps cannot both start from the same quantity.
 */
export async function mutateItems(userId: string, compute: (tx: Tx) => Promise<Change[]>) {
  await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
    const changes = await compute(tx)
    if (changes.length > 0) await writeItems(tx, userId, changes)
  })
}

/** The change that adds [delta] copies of each card to the collection; an entry at zero is removed. */
export async function collectionChanges(tx: Tx, userId: string, deltas: Map<string, number>): Promise<Change[]> {
  const owned = await readItems(userId, 'collection', { keys: [...deltas.keys()], tx })
  return [...deltas].map(([cardId, delta]) => {
    const entry = owned.get(cardId)
    const next = (entry?.quantity ?? 0) + delta
    return {
      kind: 'collection',
      key: cardId,
      data: next > 0 ? { quantity: next, foilQuantity: entry?.foilQuantity ?? 0, updatedAt: Date.now() } : null,
    }
  })
}

/** Adds [cards] to the collection of everyone who has the deck, for each copy of it they have. */
export async function changeOwnedDecks(tx: Tx, preconId: string, cards: Map<string, number>) {
  if (cards.size === 0) return
  const owners = await tx
    .select({ id: userItems.userId })
    .from(userItems)
    .where(and(eq(userItems.kind, 'precon_owned'), eq(userItems.key, preconId), isNotNull(userItems.data)))
    .orderBy(userItems.userId)
  for (const { id } of owners) {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for('update') // no changes in between
    const count = (await readItems(id, 'precon_owned', { keys: [preconId], tx })).get(preconId)?.count ?? 0
    if (count === 0) continue
    await writeItems(tx, id, await collectionChanges(tx, id, new Map([...cards].map(([card, n]) => [card, n * count]))))
  }
}
