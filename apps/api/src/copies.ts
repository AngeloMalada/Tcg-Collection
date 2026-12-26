import { and, asc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { db, type Tx } from './db.js'
import { type Change, collected, type ItemData, mutateItems, readItems } from './items.js'
import { binders, copies, lastEdits } from './schema.js'

/*
 * What sets the copies of a card apart: condition, language and the binder they are in. The synced
 * collection only counts copies, so that every version of the Android app stays right about them. The
 * table `copies` has those that are not near mint, not English or in a binder; whatever is left of the
 * count is the usual kind. When a device takes copies away, the usual ones go first.
 */

/** As Cardmarket grades them. */
export const CONDITIONS = ['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'] as const
export type Condition = (typeof CONDITIONS)[number]
export const LANGUAGES = ['EN', 'DE', 'FR', 'IT', 'ES', 'PT', 'JA', 'KO', 'ZH', 'RU'] as const
export type Language = (typeof LANGUAGES)[number]

export type CopyKind = { foil: boolean; condition: Condition; language: Language; binderId: string | null }
export type CopyGroup = CopyKind & { quantity: number }

export const copyKind = z.object({
  foil: z.boolean().default(false),
  condition: z.enum(CONDITIONS).default('NM'),
  language: z.enum(LANGUAGES).default('EN'),
  binderId: z.uuid().nullable().default(null),
})

/** Copies that a file describes. */
export const importedKind = copyKind.omit({ binderId: true }).extend({ quantity: z.number().int().min(1).max(100_000) })

const isUsual = (kind: CopyKind) => kind.condition === 'NM' && kind.language === 'EN' && kind.binderId === null
const keyOf = ({ foil, condition, language, binderId }: CopyKind) => [foil, condition, language, binderId].join('|')
const totalOf = (groups: CopyGroup[]) => groups.reduce((sum, g) => sum + g.quantity, 0)

type Counted = Pick<ItemData<'collection'>, 'quantity' | 'foilQuantity'>
type Row = typeof copies.$inferSelect

const groupOf = ({ foil, condition, language, binderId, quantity }: Row): CopyGroup => ({ foil, condition, language, binderId, quantity })

/** All copies of a card: the usual ones first, then the [special] ones. */
function groupsOf(count: Counted | undefined, special: CopyGroup[]): CopyGroup[] {
  const usual = [false, true].map((foil): CopyGroup => {
    const all = foil ? (count?.foilQuantity ?? 0) : (count?.quantity ?? 0) - (count?.foilQuantity ?? 0)
    return { foil, condition: 'NM', language: 'EN', binderId: null, quantity: all - totalOf(special.filter((g) => g.foil === foil)) }
  })
  return [...usual, ...special].filter((g) => g.quantity > 0)
}

/** Puts groups of the same kind together. */
function merged(groups: CopyGroup[]): CopyGroup[] {
  const byKind = new Map<string, CopyGroup>()
  for (const group of groups) {
    const same = byKind.get(keyOf(group))
    byKind.set(keyOf(group), same ? { ...same, quantity: same.quantity + group.quantity } : group)
  }
  return [...byKind.values()].filter((g) => g.quantity > 0)
}

async function specialCopies(userId: string, cardIds?: string[], tx: Tx | typeof db = db) {
  if (cardIds?.length === 0) return new Map<string, CopyGroup[]>()
  const rows = await tx
    .select()
    .from(copies)
    .where(and(eq(copies.userId, userId), cardIds ? inArray(copies.cardId, cardIds) : undefined))
    .orderBy(asc(copies.id))
  return new Map([...Map.groupBy(rows, (r) => r.cardId)].map(([id, of]) => [id, of.map(groupOf)]))
}

/** The copies of each card the user has, by card id. */
export async function copiesOf(userId: string, cardIds?: string[], tx: Tx | typeof db = db) {
  const owned = await readItems(userId, 'collection', { keys: cardIds, tx })
  const special = await specialCopies(userId, cardIds, tx)
  return new Map([...owned].map(([id, count]) => [id, groupsOf(count, special.get(id) ?? [])]))
}

/** Of the cards with copies out of the ordinary, all copies. */
export const unusualCopies = async (userId: string) => {
  const special = await specialCopies(userId)
  return copiesOf(userId, [...special.keys()])
}

/** Called after every change of the collection: there cannot be more special copies than there are copies. */
export async function trimCopies(tx: Tx, userId: string, changes: { key: string; data: Counted | null }[]) {
  if (changes.length === 0) return
  const counts = new Map(changes.map((c) => [c.key, c.data]))
  const rows = await tx
    .select()
    .from(copies)
    .where(and(eq(copies.userId, userId), inArray(copies.cardId, [...counts.keys()])))
    .orderBy(asc(copies.id))
  for (const ofCard of Map.groupBy(rows, (r) => `${r.foil} ${r.cardId}`).values()) {
    const { cardId, foil } = ofCard[0]!
    const count = counts.get(cardId)
    let left = foil ? (count?.foilQuantity ?? 0) : (count?.quantity ?? 0) - (count?.foilQuantity ?? 0)
    for (const row of ofCard) {
      const quantity = Math.min(row.quantity, left)
      left -= quantity
      if (quantity === row.quantity) continue
      if (quantity > 0) await tx.update(copies).set({ quantity }).where(eq(copies.id, row.id))
      else await tx.delete(copies).where(eq(copies.id, row.id))
    }
  }
}

/**
 * Lets [edit] change the copies of cards, and returns what that means for the collection. For use in
 * mutateItems(), which has locked the user.
 */
export async function editCopies(
  tx: Tx,
  userId: string,
  cardIds: string[],
  edit: (groups: CopyGroup[], cardId: string) => CopyGroup[],
): Promise<{ changes: Change[]; before: Map<string, CopyGroup[]>; after: Map<string, CopyGroup[]> }> {
  const ids = [...new Set(cardIds)]
  const current = await copiesOf(userId, ids, tx)
  const before = new Map(ids.map((id) => [id, current.get(id) ?? []]))
  const after = new Map([...before].map(([id, groups]) => [id, merged(edit(groups, id))]))
  await tx.delete(copies).where(and(eq(copies.userId, userId), inArray(copies.cardId, ids)))
  const rows = [...after].flatMap(([cardId, groups]) => groups.filter((g) => !isUsual(g)).map((g) => ({ userId, cardId, ...g })))
  for (let i = 0; i < rows.length; i += 1000) await tx.insert(copies).values(rows.slice(i, i + 1000))
  const count = (groups: CopyGroup[]) => [totalOf(groups), totalOf(groups.filter((g) => g.foil))] as const
  const changes = ids.flatMap((key): Change[] => {
    const [quantity, foil] = count(after.get(key)!)
    const [had, hadFoil] = count(before.get(key)!)
    return quantity === had && foil === hadFoil ? [] : [{ kind: 'collection', key, data: collected(quantity, foil) }]
  })
  return { changes, before, after }
}

/** [groups] with [delta] more copies of a kind, but never fewer than none. */
export const withCopies = (groups: CopyGroup[], kind: CopyKind, delta: number): CopyGroup[] => {
  const has = totalOf(groups.filter((g) => keyOf(g) === keyOf(kind)))
  return [...groups.filter((g) => keyOf(g) !== keyOf(kind)), { ...kind, quantity: Math.max(0, has + delta) }]
}

/** False if [binderId] is not one of the user's. */
export async function ownsBinder(userId: string, binderId: string | null, tx: Tx | typeof db = db) {
  if (binderId === null) return true
  const [row] = await tx.select({ id: binders.id }).from(binders).where(and(eq(binders.id, binderId), eq(binders.userId, userId)))
  return row !== undefined
}

/** Adds or takes away copies of one kind. */
export const changeCopies = (userId: string, cardId: string, kind: CopyKind, delta: number) =>
  mutateItems(userId, async (tx) => (await editCopies(tx, userId, [cardId], (groups) => withCopies(groups, kind, delta))).changes)

/** Turns up to [quantity] copies of one kind into another. */
export const moveCopies = (userId: string, cardId: string, from: CopyKind, to: CopyKind, quantity: number) =>
  mutateItems(
    userId,
    async (tx) =>
      (
        await editCopies(tx, userId, [cardId], (groups) => {
          const moved = Math.min(quantity, totalOf(groups.filter((g) => keyOf(g) === keyOf(from))))
          return withCopies(withCopies(groups, from, -moved), to, moved)
        })
      ).changes,
  )

/** An import on Android counts copies there; this says which of them are out of the ordinary, as far as there are enough usual ones. */
export const describeCopies = (userId: string, cards: { id: string; kinds: Omit<CopyGroup, 'binderId'>[] }[]) => {
  const kindsOf = new Map(cards.map((card) => [card.id, card.kinds]))
  return mutateItems(
    userId,
    async (tx) =>
      (
        await editCopies(tx, userId, [...kindsOf.keys()], (before, id) =>
          kindsOf.get(id)!.reduce((groups, { quantity, ...kind }) => {
            const usual: CopyKind = { foil: kind.foil, condition: 'NM', language: 'EN', binderId: null }
            const moved = Math.min(quantity, totalOf(groups.filter((g) => keyOf(g) === keyOf(usual))))
            return withCopies(withCopies(groups, usual, -moved), { ...kind, binderId: null }, moved)
          }, before),
        )
      ).changes,
  )
}

/** What [groups] would be if they had not been changed from [before] to [after] at some time. */
export function withoutEdit(groups: CopyGroup[], before: CopyGroup[], after: CopyGroup[]): CopyGroup[] {
  const back = before.reduce((all, g) => withCopies(all, g, g.quantity), after.reduce((all, g) => withCopies(all, g, -g.quantity), groups))
  // Copies taken away since then must not come back in another condition.
  let left = totalOf(groups) + totalOf(before) - totalOf(after)
  return back.map((g) => {
    const quantity = Math.max(0, Math.min(g.quantity, left))
    left -= quantity
    return { ...g, quantity }
  })
}

/** [groups] with [quantity] copies, [foil] of them foil: usual ones come and go first. */
export function resized(groups: CopyGroup[], quantity: number, foil: number): CopyGroup[] {
  const left = { true: Math.min(foil, quantity), false: Math.max(0, quantity - foil) }
  const special = groups.filter((g) => !isUsual(g)).map((g) => {
    const kept = Math.min(g.quantity, left[`${g.foil}`])
    left[`${g.foil}`] -= kept
    return { ...g, quantity: kept }
  })
  return groupsOf({ quantity, foilQuantity: Math.min(foil, quantity) }, special)
}

// --- Many cards at once ---

export const bulkAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('remove') }),
  z.object({ type: z.literal('add'), copies: z.number().int().min(1).max(1000) }),
  z.object({ type: z.literal('condition'), condition: z.enum(CONDITIONS) }),
  z.object({ type: z.literal('language'), language: z.enum(LANGUAGES) }),
  z.object({ type: z.literal('binder'), binderId: z.uuid().nullable() }),
])
type BulkAction = z.infer<typeof bulkAction>

function apply(action: BulkAction, groups: CopyGroup[]): CopyGroup[] {
  switch (action.type) {
    case 'remove':
      return []
    case 'add':
      return withCopies(groups, { foil: false, condition: 'NM', language: 'EN', binderId: null }, action.copies)
    case 'condition':
      return groups.map((g) => ({ ...g, condition: action.condition }))
    case 'language':
      return groups.map((g) => ({ ...g, language: action.language }))
    case 'binder':
      return groups.map((g) => ({ ...g, binderId: action.binderId }))
  }
}

/** Does the same to all copies of many cards, and remembers how they were. */
export async function editMany(userId: string, cardIds: string[], action: BulkAction) {
  await mutateItems(userId, async (tx) => {
    // Cards the user does not have have nothing to change.
    const owned = await readItems(userId, 'collection', { keys: cardIds, tx })
    const { changes, before, after } = await editCopies(tx, userId, [...owned.keys()], (groups) => apply(action, groups))
    const values = { userId, before: Object.fromEntries(before), after: Object.fromEntries(after), editedAt: new Date() }
    await tx.insert(lastEdits).values(values).onConflictDoUpdate({ target: lastEdits.userId, set: values })
    return changes
  })
}

/** Takes the last change of many cards back; copies that came or went since then stay so. False if there is none. */
export async function undoEdit(userId: string): Promise<boolean> {
  let undone = false
  await mutateItems(userId, async (tx) => {
    const [row] = await tx.delete(lastEdits).where(eq(lastEdits.userId, userId)).returning()
    if (!row) return []
    undone = true
    const known = new Set((await tx.select({ id: binders.id }).from(binders).where(eq(binders.userId, userId))).map((b) => b.id))
    const inBinder = (g: CopyGroup) => ({ ...g, binderId: g.binderId && known.has(g.binderId) ? g.binderId : null })
    const { changes } = await editCopies(tx, userId, Object.keys(row.before), (groups, id) => {
      return withoutEdit(groups, row.before[id]!.map(inBinder), (row.after[id] ?? []).map(inBinder))
    })
    return changes
  })
  return undone
}
