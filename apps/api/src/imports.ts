import { eq } from 'drizzle-orm'
import { db } from './db.js'
import { collectionChanges, type Copies, type ItemData, mutateItems, readItems } from './items.js'
import { lastImports } from './schema.js'

/*
 * Cards from a file (see transfer.ts) into the collection. What the last import added is kept for a
 * month, so that it can be taken back.
 */

/** [foilQuantity] is part of [quantity]; apps that do not know about foil leave it out. */
type Imported = { id: string; quantity: number; foilQuantity?: number }

/** Adds [cards] to the collection, or with [replace] takes over how many of each there are. */
export async function importCards(userId: string, cards: Imported[], replace: boolean) {
  await mutateItems(userId, async (tx) => {
    const owned = await readItems(userId, 'collection', { keys: cards.map((card) => card.id), tx })
    const deltas = new Map(
      cards.map(({ id, quantity, foilQuantity }): [string, Copies] => {
        const before = replace ? owned.get(id) : undefined
        return [
          id,
          { quantity: quantity - (before?.quantity ?? 0), foil: foilQuantity === undefined ? 0 : foilQuantity - (before?.foilQuantity ?? 0) },
        ]
      }),
    )
    const changes = await collectionChanges(tx, userId, deltas)
    const added = Object.fromEntries(
      changes.map(({ key, data }): [string, [number, number]] => {
        const [before, after] = [owned.get(key), data as ItemData<'collection'> | null]
        return [key, [(after?.quantity ?? 0) - (before?.quantity ?? 0), (after?.foilQuantity ?? 0) - (before?.foilQuantity ?? 0)]]
      }),
    )
    const values = { userId, added, importedAt: new Date() }
    await tx.insert(lastImports).values(values).onConflictDoUpdate({ target: lastImports.userId, set: values })
    return changes
  })
}

/** When the user last imported cards, and how many different ones; null if that cannot be undone any more. */
export async function lastImport(userId: string) {
  const [row] = await db.select().from(lastImports).where(eq(lastImports.userId, userId))
  return row ? { importedAt: row.importedAt.getTime(), cards: Object.keys(row.added).length } : null
}

/** Takes back what the last import added. Changes made since then stay. False if there is none. */
export async function undoImport(userId: string): Promise<boolean> {
  let undone = false
  await mutateItems(userId, async (tx) => {
    const [row] = await tx.delete(lastImports).where(eq(lastImports.userId, userId)).returning()
    if (!row) return []
    undone = true
    return collectionChanges(tx, userId, new Map(Object.entries(row.added).map(([id, [quantity, foil]]) => [id, { quantity: -quantity, foil: -foil }])))
  })
  return undone
}
