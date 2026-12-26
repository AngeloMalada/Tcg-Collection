import { Hono } from 'hono'
import { z } from 'zod'
import type { AuthEnv } from '../auth.js'
import { addBinder, binderSettings, bindersOf, changeBinder, deleteBinder } from '../binders.js'
import * as catalog from '../catalog.js'
import { bulkAction, changeCopies, copiesOf, copyKind, describeCopies, editMany, importedKind, moveCopies, ownsBinder, undoEdit, unusualCopies } from '../copies.js'
import { type Change, listCardKey, mutateItems, readItems } from '../items.js'
import { cardsById, cardStates, setNames } from '../lists.js'
import { nameKey } from '../names.js'
import { plainNumber } from '../scan.js'
import type { CardRow } from '../schema.js'
import { validate } from '../validate.js'
import { gameSchema } from './catalog.js'

const byGame = validate('query', z.object({ game: gameSchema }))
const id = validate('param', z.object({ id: z.uuid() }))
const noBinder = { error: 'You have no such binder.' }

/** One card for each name: the one with the lowest number. */
function onePerName(cards: CardRow[]) {
  const number = (card: CardRow) => Number(/\d+/.exec(plainNumber(card.collectorNumber))?.[0] ?? Infinity)
  return [...Map.groupBy(cards, (c) => nameKey(c.name)).values()].map((same) => same.toSorted((a, b) => number(a) - number(b) || a.id.localeCompare(b.id))[0]!)
}

/** What people know about their copies: condition, language and place; and changing many at once. */
export const copyRoutes = new Hono<AuthEnv>()
  /** A card with how many the user has of it. */
  .get('/cards/:id', async (c) => {
    const [userId, cardId] = [c.get('user').id, c.req.param('id')]
    const card = (await cardsById(userId, [cardId])).get(cardId)
    if (!card) return c.json({ error: 'No such card.' }, 404)
    const [setName, stateOf] = await Promise.all([setNames(userId, [card]), cardStates(userId, [cardId])])
    return c.json({ card: { ...card, ...setName(card.setId), ...stateOf(cardId) } }, 200)
  })
  /** The copies of a card by condition, language and binder. */
  .get('/cards/:id/copies', async (c) => {
    const cardId = c.req.param('id')
    return c.json({ copies: (await copiesOf(c.get('user').id, [cardId])).get(cardId) ?? [] }, 200)
  })
  /** Adds copies of one kind, or takes some away. */
  .post('/cards/:id/copies', validate('json', copyKind.extend({ delta: z.number().int().min(-1000).max(1000) })), async (c) => {
    const userId = c.get('user').id
    const { delta, ...kind } = c.req.valid('json')
    if (!(await ownsBinder(userId, kind.binderId))) return c.json(noBinder, 404)
    await changeCopies(userId, c.req.param('id'), kind, delta)
    return c.json({ ok: true }, 200)
  })
  /** Turns copies of one kind into another, as when they get worn or go to another binder. */
  .post('/cards/:id/copies/move', validate('json', z.object({ from: copyKind, to: copyKind, quantity: z.number().int().min(1).max(1_000_000) })), async (c) => {
    const userId = c.get('user').id
    const { from, to, quantity } = c.req.valid('json')
    if (!(await ownsBinder(userId, to.binderId))) return c.json(noBinder, 404)
    await moveCopies(userId, c.req.param('id'), from, to, quantity)
    return c.json({ ok: true }, 200)
  })
  /** The copies of all cards that have some out of the ordinary, by card id. */
  .get('/copies', async (c) => c.json({ copies: Object.fromEntries(await unusualCopies(c.get('user').id)) }, 200))
  .post(
    '/copies',
    validate('json', z.object({ cards: z.array(z.object({ id: z.string().min(1).max(500), kinds: z.array(importedKind).min(1).max(200) })).min(1).max(10_000) })),
    async (c) => {
      await describeCopies(c.get('user').id, c.req.valid('json').cards)
      return c.json({ ok: true }, 200)
    },
  )

  /** Does the same to all copies of the cards. */
  .post('/collection/bulk', validate('json', z.object({ cardIds: z.array(z.string().min(1).max(500)).min(1).max(20_000), action: bulkAction })), async (c) => {
    const userId = c.get('user').id
    const { cardIds, action } = c.req.valid('json')
    if (action.type === 'binder' && !(await ownsBinder(userId, action.binderId))) return c.json(noBinder, 404)
    await editMany(userId, cardIds, action)
    return c.json({ ok: true }, 200)
  })
  .post('/collection/bulk/undo', async (c) =>
    (await undoEdit(c.get('user').id)) ? c.json({ ok: true }, 200) : c.json({ error: 'There is nothing to undo.' }, 404),
  )

  .get('/binders', byGame, async (c) => c.json({ binders: await bindersOf(c.get('user').id, c.req.valid('query').game) }, 200))
  .post('/binders', validate('json', binderSettings.extend({ id: z.uuid() })), async (c) => {
    const { id, ...settings } = c.req.valid('json')
    return (await addBinder(c.get('user').id, id, settings)) ? c.json({ ok: true }, 201) : c.json({ error: 'You have too many binders.' }, 400)
  })
  .patch('/binders/:id', id, validate('json', binderSettings.partial()), async (c) =>
    (await changeBinder(c.get('user').id, c.req.valid('param').id, c.req.valid('json'))) ? c.json({ ok: true }, 200) : c.json(noBinder, 404),
  )
  .delete('/binders/:id', id, async (c) => {
    await deleteBinder(c.get('user').id, c.req.valid('param').id)
    return c.json({ ok: true }, 200)
  })

  /**
   * Puts the cards of a set that the user lacks on a want list: one of theirs, or a new one with
   * [listId]. With [unique], any printing of a card within the set will do.
   */
  .post('/sets/:id/missing', validate('json', z.object({ listId: z.uuid(), unique: z.boolean() })), async (c) => {
    const userId = c.get('user').id
    const { listId, unique } = c.req.valid('json')
    const found = await catalog.getSetWithCards(c.req.param('id'))
    if (!found) return c.json({ error: 'No such set.' }, 404)
    const { set, cards } = found
    let added = 0
    let isWrong = false
    await mutateItems(userId, async (tx): Promise<Change[]> => {
      const owned = await readItems(userId, 'collection', { keys: cards.map((card) => card.id), tx })
      const list = (await readItems(userId, 'card_list', { keys: [listId], tx })).get(listId)
      const listed = await readItems(userId, 'list_card', { tx })
      if (list && (list.type !== 'WANT' || list.game !== set.game)) {
        isWrong = true
        return []
      }
      const ownedNames = new Set(cards.filter((card) => owned.has(card.id)).map((card) => nameKey(card.name)))
      const missing = unique ? onePerName(cards).filter((card) => !ownedNames.has(nameKey(card.name))) : cards.filter((card) => !owned.has(card.id))
      const wanted = missing.filter((card) => !listed.has(listCardKey(listId, false, card.id)))
      added = wanted.length
      if (added === 0) return []
      const now = Date.now()
      const name = `Missing from ${set.name}`
      return [
        ...(list ? [] : [{ kind: 'card_list' as const, key: listId, data: { name: name.length > 60 ? `${name.slice(0, 59)}…` : name, game: set.game, type: 'WANT', public: false, createdAt: now } }]),
        ...wanted.map((card): Change => ({
          kind: 'list_card',
          key: listCardKey(listId, false, card.id),
          data: { listId, entryKey: card.id, foil: false, cardId: card.id, cardName: card.name, quantity: 1, updatedAt: now },
        })),
      ]
    })
    if (isWrong) return c.json({ error: 'That is not a want list for this game.' }, 400)
    return c.json({ added }, 200)
  })
