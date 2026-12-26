import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { and, eq, gt, inArray, isNotNull, lt, lte, ne, or, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { trimCopies } from './copies.js'
import { db, type Tx } from './db.js'
import { listFollows, listShares, syncBatches, userItems, users } from './schema.js'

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
  /** key: card id. The foil copies are part of [quantity]. */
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
/**
 * A change of something that is counted. With [base], what the server had when the device last heard
 * from it (null for nothing), only the difference counts, so that copies added on two devices at once
 * add up. Android versions up to 1.31 leave it out, and overwrite what is there.
 */
const countedChange = <K extends ItemKind, S extends z.ZodType>(kind: K, data: S) =>
  change(kind, data).extend({ base: data.nullable().optional() })

export const changeSchema = z.discriminatedUnion('kind', [
  countedChange('collection', itemData.collection),
  z.object({ kind: z.literal('card_list'), key: z.uuid(), data: itemData.card_list.nullable() }),
  countedChange('list_card', itemData.list_card),
  change('list', itemData.list),
  change('fav_set', itemData.fav_set),
  change('fav_precon', itemData.fav_precon),
  change('fav_card', itemData.fav_card),
  countedChange('precon_owned', itemData.precon_owned),
  change('custom_precon', itemData.custom_precon),
])
export type Change = { kind: ItemKind; key: string; data: unknown; base?: unknown }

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
  await trimCopies(tx, userId, unique.filter((c) => c.kind === 'collection') as { key: string; data: Collected | null }[])
  return rev
}

type Collected = ItemData<'collection'>

/** The entry for [quantity] copies of a card, [foil] of them foil; null when there are none. */
export function collected(quantity: number, foil: number, updatedAt = Date.now()): Collected | null {
  return quantity > 0 ? { quantity, foilQuantity: Math.min(Math.max(0, foil), quantity), updatedAt } : null
}

/** What becomes of the [current] item when a device made [data] of what was [base]. */
function rebase({ kind, data, base }: Change, current: unknown): unknown {
  if (kind === 'collection') {
    const [now, from, to] = [current, base, data] as (Collected | null | undefined)[]
    const count = (of: 'quantity' | 'foilQuantity') => (now?.[of] ?? 0) + (to?.[of] ?? 0) - (from?.[of] ?? 0)
    return collected(count('quantity'), count('foilQuantity'), Math.max(now?.updatedAt ?? 0, to?.updatedAt ?? Date.now()))
  }
  if (kind === 'precon_owned') {
    const [now, from, to] = [current, base, data] as (ItemData<'precon_owned'> | null | undefined)[]
    const count = (now?.count ?? 0) + (to?.count ?? 0) - (from?.count ?? 0)
    return count > 0 ? { count } : null
  }
  // Whoever takes a card off a list wants it gone, however many there are.
  if (kind !== 'list_card' || !data) return data
  const [now, from, to] = [current, base, data] as [ItemData<'list_card'> | null, ItemData<'list_card'> | null, ItemData<'list_card'>]
  const quantity = (now?.quantity ?? 0) + to.quantity - (from?.quantity ?? 0)
  return quantity > 0 ? { ...to, quantity } : null
}

/** Applies the changes that say what they started from to what is stored now. [differ] are the keys where that is not what the device has. */
async function rebaseChanges(tx: Tx, userId: string, changes: Change[]) {
  const differ = new Map<string, Set<string>>()
  const current = new Map<string, unknown>()
  for (const kind of ['collection', 'precon_owned', 'list_card'] as const) {
    const keys = changes.filter((c) => c.kind === kind && c.base !== undefined).map((c) => c.key)
    for (const [key, data] of await readItems(userId, kind, { keys, tx })) current.set(`${kind}|${key}`, data)
  }
  const rebased = changes.map((c): Change => {
    if (c.base === undefined) {
      const entry = c.kind === 'collection' ? (c.data as Collected | null) : null
      return entry ? { ...c, data: { ...entry, foilQuantity: Math.min(entry.foilQuantity, entry.quantity) } } : c
    }
    const data = rebase(c, current.get(`${c.kind}|${c.key}`) ?? null)
    if (!isDeepStrictEqual(data, c.data)) differ.set(c.kind, (differ.get(c.kind) ?? new Set()).add(c.key))
    return { kind: c.kind, key: c.key, data }
  })
  return { rebased, differ }
}

/** Whether this is the first time the user sends this [batch] of changes. */
async function isNewBatch(tx: Tx, userId: string, batch: string) {
  const { rowCount } = await tx.insert(syncBatches).values({ userId, id: batch }).onConflictDoNothing()
  return rowCount === 1
}

/** A device sends a batch again until it gets an answer, but not for this long. */
export const forgetBatches = () => db.delete(syncBatches).where(lt(syncBatches.storedAt, sql`now() - interval '180 days'`))

/**
 * Stores a device's changes and returns everything that changed elsewhere after [since]. A [batch]
 * that was stored before, whose answer got lost, is not stored again.
 */
export async function syncItems(userId: string, since: number, changes: Change[], batch?: string) {
  return db.transaction(async (tx) => {
    let rev: number
    let written = false
    let differ = new Map<string, Set<string>>()
    // Locked, so that nothing changes between reading the counts and writing them.
    if (changes.length > 0) await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update')
    if (changes.length > 0 && (!batch || (await isNewBatch(tx, userId, batch)))) {
      const result = await rebaseChanges(tx, userId, await fromLegacyList(tx, userId, changes))
      differ = result.differ
      rev = await writeItems(tx, userId, result.rebased)
      written = true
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
          // The device already has its own changes, except where they came on top of others.
          written
            ? or(ne(userItems.rev, rev), ...[...differ].map(([kind, keys]) => and(eq(userItems.kind, kind), inArray(userItems.key, [...keys]))))
            : undefined,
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

/** Copies to add, or to take away if negative: [quantity] in all, [foil] of them foil. */
export type Copies = { quantity: number; foil: number }
export const plainCopies = (quantity: number): Copies => ({ quantity, foil: 0 })

/**
 * The changes that add copies of each card to the collection; an entry at zero is removed. Copies that
 * are taken away without saying which are foil only when there are no others left.
 */
export async function collectionChanges(tx: Tx, userId: string, deltas: Map<string, Copies>): Promise<Change[]> {
  const owned = await readItems(userId, 'collection', { keys: [...deltas.keys()], tx })
  return [...deltas].map(([cardId, delta]) => {
    const { quantity = 0, foilQuantity = 0 } = owned.get(cardId) ?? {}
    return { kind: 'collection', key: cardId, data: collected(quantity + delta.quantity, foilQuantity + delta.foil) }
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
    await writeItems(tx, id, await collectionChanges(tx, id, new Map([...cards].map(([card, n]) => [card, plainCopies(n * count)]))))
  }
}
