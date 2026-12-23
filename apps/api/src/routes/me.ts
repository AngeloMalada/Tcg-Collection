import { waitUntil } from '@vercel/functions'
import { Hono } from 'hono'
import { z } from 'zod'
import { type AuthEnv, requireUser } from '../auth.js'
import * as catalog from '../catalog.js'
import {
  type Change,
  changeSchema,
  collectionChanges,
  type ItemData,
  listKey,
  mutateItems,
  readItems,
  syncItems,
} from '../items.js'
import type { CardRow, Game } from '../schema.js'
import { validate } from '../validate.js'
import { gameSchema } from './catalog.js'

/** Cards by id, including those of the user's own custom decks. */
async function cardsById(userId: string, ids: string[]): Promise<Map<string, CardRow>> {
  const cards = await catalog.getCards(ids.filter((id) => !id.startsWith('custom:')))
  if (ids.some((id) => id.startsWith('custom:'))) {
    for (const deck of (await readItems(userId, 'custom_precon')).values()) {
      for (const { card } of customCards(deck)) cards.set(card.id, card)
    }
  }
  return cards
}

function customCards(deck: ItemData<'custom_precon'>): { card: CardRow; quantity: number }[] {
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
    },
  }))
}

async function setNames(userId: string) {
  const [sets, decks] = await Promise.all([catalog.listSets(), readItems(userId, 'custom_precon')])
  const names = new Map(sets.map((s) => [s.id, { setName: s.name, setCode: s.code }]))
  for (const deck of decks.values()) names.set(deck.setId, { setName: deck.name, setCode: deck.setCode })
  return (setId: string) => {
    const code = setId.slice(setId.lastIndexOf(':') + 1).toUpperCase()
    return names.get(setId) ?? { setName: code, setCode: code }
  }
}

/** A deck from the catalog or one of the user's own. */
async function findDeck(userId: string, preconId: string) {
  const custom = (await readItems(userId, 'custom_precon', { keys: [preconId] })).get(preconId)
  if (custom) return customCards(custom)
  return (await catalog.getPreconWithCards(preconId))?.cards ?? null
}

const delta = z.number().int().min(-1000).max(1000)
const byGame = validate('query', z.object({ game: gameSchema }))

/** Everything about the signed-in user: device sync, and the ready-made views the web app shows. */
export const meRoutes = new Hono<AuthEnv>()
  .use(requireUser)

  .post(
    '/sync',
    validate('json', z.object({ since: z.number().int().min(0), changes: z.array(changeSchema).max(5000) })),
    async (c) => {
      const { since, changes } = c.req.valid('json')
      const result = await syncItems(c.get('user').id, since, changes)
      const cardIds = changes.flatMap((ch) =>
        !ch.data ? [] : ch.kind === 'collection' ? [ch.key] : ch.kind === 'list' && ch.data.cardId ? [ch.data.cardId] : [],
      )
      if (cardIds.length > 0) waitUntil(catalog.loadMissingCards(cardIds))
      return c.json(result, 200)
    },
  )

  .get('/sets', byGame, async (c) => {
    const userId = c.get('user').id
    const { game } = c.req.valid('query')
    const [sets, owned, favorites] = await Promise.all([
      catalog.listSets(game),
      readItems(userId, 'collection'),
      readItems(userId, 'fav_set'),
    ])
    const collected = new Map<string, number>()
    for (const id of owned.keys()) {
      const setId = catalog.setIdOfCard(id)
      collected.set(setId, (collected.get(setId) ?? 0) + 1)
    }
    return c.json(
      { sets: sets.map((s) => ({ ...s, collected: collected.get(s.id) ?? 0, favorite: favorites.has(s.id) })) },
      200,
    )
  })

  .get('/sets/:id', async (c) => {
    const userId = c.get('user').id
    const found = await catalog.getSetWithCards(c.req.param('id'))
    if (!found) return c.json({ error: 'No such set.' }, 404)
    const ids = found.cards.map((card) => card.id)
    const [owned, favorites] = await Promise.all([
      readItems(userId, 'collection', { keys: ids }),
      readItems(userId, 'fav_card', { keys: ids }),
    ])
    return c.json(
      {
        set: found.set,
        cards: found.cards.map((card) => ({
          ...card,
          quantity: owned.get(card.id)?.quantity ?? 0,
          favorite: favorites.has(card.id),
        })),
      },
      200,
    )
  })

  .get('/collection', byGame, async (c) => {
    const userId = c.get('user').id
    const { game } = c.req.valid('query')
    const owned = await readItems(userId, 'collection')
    const [cards, favorites, setName] = await Promise.all([
      cardsById(userId, [...owned.keys()]),
      readItems(userId, 'fav_card'),
      setNames(userId),
    ])
    const missing = [...owned.keys()].filter((id) => !cards.has(id))
    if (missing.length > 0) waitUntil(catalog.loadMissingCards(missing))
    return c.json(
      {
        /** Owned cards whose details are still being downloaded. */
        pending: missing.length,
        cards: [...owned]
          .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
          .flatMap(([id, entry]) => {
            const card = cards.get(id)
            if (card?.game !== game) return []
            return [{ ...card, ...setName(card.setId), quantity: entry.quantity, favorite: favorites.has(id) }]
          }),
      },
      200,
    )
  })
  .post('/collection', validate('json', z.object({ cardId: z.string().min(1).max(500), delta })), async (c) => {
    const userId = c.get('user').id
    const { cardId, delta } = c.req.valid('json')
    await mutateItems(userId, (tx) => collectionChanges(tx, userId, new Map([[cardId, delta]])))
    return c.json({ ok: true }, 200)
  })

  .get('/lists', byGame, async (c) => {
    const userId = c.get('user').id
    const { game } = c.req.valid('query')
    const entries = [...(await readItems(userId, 'list')).values()].filter((e) => e.game === game)
    const [cards, setName] = await Promise.all([
      cardsById(userId, entries.flatMap((e) => e.cardId ?? [])),
      setNames(userId),
    ])
    return c.json(
      {
        entries: entries
          .map((e) => {
            const card = e.cardId ? (cards.get(e.cardId) ?? null) : null
            return { ...e, card, ...(card ? setName(card.setId) : { setName: null, setCode: null }) }
          })
          .sort((a, b) => a.cardName.localeCompare(b.cardName) || (a.setCode ?? '').localeCompare(b.setCode ?? '')),
      },
      200,
    )
  })
  .post(
    '/lists',
    validate(
      'json',
      z.object({
        listType: z.enum(['WANT', 'TRADE']),
        foil: z.boolean(),
        /** Null for any version of the card. */
        cardId: z.string().min(1).max(500).nullable(),
        cardName: z.string().trim().min(1).max(500),
        game: gameSchema,
        delta,
      }),
    ),
    async (c) => {
      const userId = c.get('user').id
      const { delta, ...entry } = c.req.valid('json')
      const entryKey = entry.cardId ?? `any:${entry.game}:${entry.cardName.toLowerCase()}`
      const key = listKey(entry.listType, entry.foil, entryKey)
      await mutateItems(userId, async (tx): Promise<Change[]> => {
        const existing = (await readItems(userId, 'list', { keys: [key], tx })).get(key)
        const quantity = (existing?.quantity ?? 0) + delta
        const data = quantity > 0 ? { entryKey, ...entry, quantity, updatedAt: Date.now() } : null
        return [{ kind: 'list', key, data }]
      })
      return c.json({ ok: true }, 200)
    },
  )

  .post(
    '/favorites',
    validate(
      'json',
      z.object({ type: z.enum(['set', 'precon', 'card']), id: z.string().min(1).max(500), favorite: z.boolean() }),
    ),
    async (c) => {
      const { type, id, favorite } = c.req.valid('json')
      await mutateItems(c.get('user').id, async () => [{ kind: `fav_${type}`, key: id, data: favorite ? {} : null }])
      return c.json({ ok: true }, 200)
    },
  )

  .get('/precons', byGame, async (c) => {
    const userId = c.get('user').id
    const { game } = c.req.valid('query')
    const [official, custom, owned, favorites] = await Promise.all([
      catalog.listPrecons(game),
      readItems(userId, 'custom_precon'),
      readItems(userId, 'precon_owned'),
      readItems(userId, 'fav_precon'),
    ])
    const own = [...custom]
      .filter(([, d]) => d.game === game)
      .map(([id, d]) => ({
        id,
        game: d.game as Game,
        name: d.name,
        category: d.category,
        releaseYear: d.releaseYear,
        setCode: d.setCode,
        description: d.description,
        deckFileName: null,
      }))
    return c.json(
      {
        precons: [...own, ...official].map((p) => ({
          ...p,
          owned: owned.get(p.id)?.count ?? 0,
          favorite: favorites.has(p.id),
        })),
      },
      200,
    )
  })
  .get('/precons/:id/cards', async (c) => {
    const userId = c.get('user').id
    const deck = await findDeck(userId, c.req.param('id'))
    if (!deck) return c.json({ error: 'No such precon.' }, 404)
    const owned = await readItems(userId, 'collection', { keys: deck.map((d) => d.card.id) })
    return c.json(
      { cards: deck.map((d) => ({ ...d.card, inDeck: d.quantity, quantity: owned.get(d.card.id)?.quantity ?? 0 })) },
      200,
    )
  })
  /** Adds one copy of a precon, with all its cards, to the collection, or takes one out. */
  .post('/precons/:id/owned', validate('json', z.object({ delta: z.literal([1, -1]) })), async (c) => {
    const userId = c.get('user').id
    const preconId = c.req.param('id')
    const { delta } = c.req.valid('json')
    const deck = await findDeck(userId, preconId)
    if (!deck?.length) return c.json({ error: 'This deck has no card list yet.' }, 404)
    await mutateItems(userId, async (tx): Promise<Change[]> => {
      const count = (await readItems(userId, 'precon_owned', { keys: [preconId], tx })).get(preconId)?.count ?? 0
      if (count + delta < 0) return []
      return [
        { kind: 'precon_owned', key: preconId, data: count + delta > 0 ? { count: count + delta } : null },
        ...(await collectionChanges(tx, userId, new Map(deck.map((d) => [d.card.id, d.quantity * delta])))),
      ]
    })
    return c.json({ ok: true }, 200)
  })
