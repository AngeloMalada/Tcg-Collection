import { eq } from 'drizzle-orm'
import { type CopyGroup, editCopies, resized, withCopies, withoutEdit } from './copies.js'
import { db } from './db.js'
import { collectionChanges, type Copies, mutateItems } from './items.js'
import { lastImports } from './schema.js'

/*
 * Cards from a file (see transfer.ts) into the collection. What the last import added is kept for a
 * month, so that it can be taken back.
 */

/**
 * [foilQuantity] is part of [quantity]; apps that do not know about foil leave it out. [kinds] are those
 * of the copies that are not near mint and English.
 */
type Imported = { id: string; quantity: number; foilQuantity?: number; kinds?: Omit<CopyGroup, 'binderId'>[] }

/** Adds [cards] to the collection, or with [replace] takes over how many of each there are. */
export async function importCards(userId: string, cards: Imported[], replace: boolean) {
  const byId = new Map(cards.map((card) => [card.id, card]))
  await mutateItems(userId, async (tx) => {
    const { changes, before, after } = await editCopies(tx, userId, [...byId.keys()], (groups, id) => {
      const { quantity, foilQuantity, kinds = [] } = byId.get(id)!
      const special = kinds.map((kind) => ({ ...kind, binderId: null }))
      const had = countOf(groups)
      if (!replace) {
        const added = resized(special, quantity, foilQuantity ?? special.reduce((sum, g) => sum + (g.foil ? g.quantity : 0), 0))
        return added.reduce((all, g) => withCopies(all, g, g.quantity), groups)
      }
      // A file that says nothing about condition or language says nothing against them either.
      return resized(special.length > 0 ? special : groups, quantity, foilQuantity ?? had.foil)
    })
    const added = Object.fromEntries(
      [...after].map(([id, groups]): [string, [number, number]] => {
        const [now, had] = [countOf(groups), countOf(before.get(id)!)]
        return [id, [now.quantity - had.quantity, now.foil - had.foil]]
      }),
    )
    const values = { userId, added, before: Object.fromEntries(before), after: Object.fromEntries(after), importedAt: new Date() }
    await tx.insert(lastImports).values(values).onConflictDoUpdate({ target: lastImports.userId, set: values })
    return changes
  })
}

const countOf = (groups: CopyGroup[]): Copies => ({
  quantity: groups.reduce((sum, g) => sum + g.quantity, 0),
  foil: groups.reduce((sum, g) => sum + (g.foil ? g.quantity : 0), 0),
})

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
    const { before, after } = row
    if (before && after) {
      return (await editCopies(tx, userId, Object.keys(before), (groups, id) => withoutEdit(groups, before[id]!, after[id] ?? []))).changes
    }
    return collectionChanges(tx, userId, new Map(Object.entries(row.added).map(([id, [quantity, foil]]) => [id, { quantity: -quantity, foil: -foil }])))
  })
  return undone
}
