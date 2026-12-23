import { randomBytes } from 'node:crypto'
import { waitUntil } from '@vercel/functions'
import { Hono } from 'hono'
import { z } from 'zod'
import { type AuthEnv, requireUser } from '../auth.js'
import * as catalog from '../catalog.js'
import { isUniversesBeyond } from '../categories.js'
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
import type { Tx } from '../db.js'
import type { CardRow, Game } from '../schema.js'
import { countBy, nameKey, parseDecklist } from '../names.js'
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
  if (custom) return { description: custom.description, cards: customCards(custom) }
  const official = await catalog.getPreconWithCards(preconId)
  return official && { description: official.precon.description, cards: official.cards }
}

/** The changes that add a copy of a deck with all its cards, or take one out. */
async function ownedPreconChanges(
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
    ...(await collectionChanges(tx, userId, new Map(deck.map((d) => [d.card.id, d.quantity * delta])))),
  ]
}

/** What the user has of a card: owned copies, favourite, and (non-foil) copies on their lists. */
async function cardStates(userId: string, ids?: string[]) {
  const [owned, favorites, lists] = await Promise.all([
    readItems(userId, 'collection', { keys: ids }),
    readItems(userId, 'fav_card', { keys: ids }),
    readItems(userId, 'list'),
  ])
  return (id: string) => ({
    quantity: owned.get(id)?.quantity ?? 0,
    favorite: favorites.has(id),
    want: lists.get(listKey('WANT', false, id))?.quantity ?? 0,
    trade: lists.get(listKey('TRADE', false, id))?.quantity ?? 0,
  })
}

/** Owned copies per card name, all printings together. */
async function ownedByName(userId: string, game: Game) {
  const owned = await readItems(userId, 'collection')
  const cards = await cardsById(userId, [...owned.keys()])
  return countBy(
    [...cards.values()].filter((card) => card.game === game),
    (card) => card.name,
    (card) => owned.get(card.id)?.quantity ?? 0,
  )
}

const delta = z.number().int().min(-1000).max(1000)
const byGame = validate('query', z.object({ game: gameSchema }))
const text = z.string().trim().max(500)

/** Everything about the signed-in user: device sync, and the ready-made views the web app shows. */
export const meRoutes = new Hono<AuthEnv>()
  .use(requireUser)

  .get('/', (c) => c.json({ username: c.get('user').username }, 200))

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

  /** With `unique`, all printings of a card within a set count as one. */
  .get('/sets', validate('query', z.object({ game: gameSchema, unique: z.literal('true').optional() })), async (c) => {
    const userId = c.get('user').id
    const { game, unique } = c.req.valid('query')
    const [sets, owned, favorites, nameCounts] = await Promise.all([
      catalog.listSets(game),
      readItems(userId, 'collection'),
      readItems(userId, 'fav_set'),
      unique ? catalog.countNames(game) : new Map<string, number>(),
    ])
    const cards = unique ? await catalog.getCards([...owned.keys()]) : new Map<string, CardRow>()
    const collected = new Map<string, Set<string>>()
    for (const id of owned.keys()) {
      const setId = catalog.setIdOfCard(id)
      if (!collected.has(setId)) collected.set(setId, new Set())
      collected.get(setId)!.add(cards.get(id)?.name ?? id)
    }
    return c.json(
      {
        sets: sets.map((s) => ({
          ...s,
          cardCount: nameCounts.get(s.id) ?? s.cardCount,
          collected: collected.get(s.id)?.size ?? 0,
          favorite: favorites.has(s.id),
        })),
      },
      200,
    )
  })

  .get('/sets/:id', async (c) => {
    const userId = c.get('user').id
    const found = await catalog.getSetWithCards(c.req.param('id'))
    if (!found) return c.json({ error: 'No such set.' }, 404)
    const stateOf = await cardStates(userId, found.cards.map((card) => card.id))
    const { name: setName, code: setCode } = found.set
    return c.json(
      { set: found.set, cards: found.cards.map((card) => ({ ...card, setName, setCode, ...stateOf(card.id) })) },
      200,
    )
  })

  .get('/collection', byGame, async (c) => {
    const userId = c.get('user').id
    const { game } = c.req.valid('query')
    const owned = await readItems(userId, 'collection')
    const [cards, stateOf, setName, precons] = await Promise.all([
      cardsById(userId, [...owned.keys()]),
      cardStates(userId),
      setNames(userId),
      readItems(userId, 'precon_owned'),
    ])
    const missing = [...owned.keys()].filter((id) => !cards.has(id))
    if (missing.length > 0) waitUntil(catalog.loadMissingCards(missing))
    const sum = (counts: number[]) => counts.reduce((total, n) => total + n, 0)
    return c.json(
      {
        /** Owned cards whose details are still being downloaded. */
        pending: missing.length,
        /** Totals over both games. */
        stats: {
          copies: sum([...owned.values()].map((entry) => entry.quantity)),
          unique: owned.size,
          /** The same, counting all printings of a card within a set as one. */
          uniqueNames: new Set([...owned.keys()].map((id) => `${catalog.setIdOfCard(id)}|${cards.get(id)?.name ?? id}`)).size,
          precons: sum([...precons.values()].map((p) => p.count)),
        },
        cards: [...owned]
          .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
          .flatMap(([id]) => {
            const card = cards.get(id)
            return card?.game === game ? [{ ...card, ...setName(card.setId), ...stateOf(id) }] : []
          })
          .sort((a, b) => Number(b.favorite) - Number(a.favorite)),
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

  .get('/printings', validate('query', z.object({ game: gameSchema, name: text.min(1) })), async (c) => {
    const { game, name } = c.req.valid('query')
    const printings = await catalog.findPrintings(game, name)
    const stateOf = await cardStates(c.get('user').id, printings.map((p) => p.card.id))
    return c.json({ printings: printings.map((p) => ({ ...p, owned: stateOf(p.card.id).quantity })) }, 200)
  })

  .get('/lists', byGame, async (c) => {
    const userId = c.get('user').id
    const { game } = c.req.valid('query')
    const entries = [...(await readItems(userId, 'list')).values()].filter((e) => e.game === game)
    const cardIds = entries.flatMap((e) => e.cardId ?? [])
    const anyVersion = entries.filter((e) => !e.cardId).map((e) => e.cardName)
    const [cards, stateOf, setName, ownedNamed, printings] = await Promise.all([
      cardsById(userId, cardIds),
      cardStates(userId, cardIds),
      setNames(userId),
      anyVersion.length > 0 ? ownedByName(userId, game) : new Map<string, number>(),
      catalog.getCardsByName(game, anyVersion),
    ])
    const images = new Map(printings.filter((p) => p.imageUrl).map((p) => [nameKey(p.name), p.imageUrl]))
    return c.json(
      {
        entries: entries
          .map((e) => {
            const row = e.cardId ? cards.get(e.cardId) : undefined
            const card = row ? { ...row, ...setName(row.setId), ...stateOf(row.id) } : null
            return {
              ...e,
              card,
              /** Owned copies of this printing, or of every printing when any version will do. */
              owned: e.cardId ? stateOf(e.cardId).quantity : (ownedNamed.get(nameKey(e.cardName)) ?? 0),
              imageUrl: e.cardId ? (card?.imageUrl ?? null) : (images.get(nameKey(e.cardName)) ?? null),
            }
          })
          .sort(
            (a, b) =>
              a.cardName.localeCompare(b.cardName) ||
              Number(a.cardId !== null) - Number(b.cardId !== null) ||
              (a.card?.setCode ?? '').localeCompare(b.card?.setCode ?? '') ||
              Number(a.foil) - Number(b.foil),
          ),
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

  /** Compares a friend's list with what the user wants, trades and owns. Entries keep the given order. */
  .post(
    '/shared-list',
    validate(
      'json',
      z.object({
        game: gameSchema,
        /** A line may lack its name when it says which printing it is. */
        lines: z.array(z.object({ name: text, setCode: text.nullable(), collectorNumber: text.nullable() })).max(2000),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id
      const { game, lines } = c.req.valid('json')
      const found = await catalog.findByNumber(game, lines.filter((l) => !l.name))
      const named = lines.map((line) => {
        if (line.name) return line
        const card = found(line)
        return {
          ...line,
          name: card?.name ?? `${line.setCode} #${line.collectorNumber}`,
          collectorNumber: card?.collectorNumber ?? line.collectorNumber,
        }
      })
      const [printings, lists, owned, setName] = await Promise.all([
        catalog.getCardsByName(game, named.map((l) => l.name)),
        readItems(userId, 'list'),
        ownedByName(userId, game),
        setNames(userId),
      ])
      const stateOf = await cardStates(userId, printings.map((p) => p.id))
      const cardsByName = Map.groupBy(
        printings.map((p) => ({ ...p, ...setName(p.setId), ...stateOf(p.id) })),
        (card) => nameKey(card.name),
      )
      const listed = (type: 'WANT' | 'TRADE') =>
        countBy(
          [...lists.values()].filter((e) => e.game === game && e.listType === type),
          (e) => e.cardName,
          (e) => e.quantity,
        )
      const [want, trade] = [listed('WANT'), listed('TRADE')]
      const same = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase()
      return c.json(
        {
          entries: named.map((line) => {
            const key = nameKey(line.name)
            const cards = cardsByName.get(key) ?? []
            return {
              ...line,
              want: want.get(key) ?? 0,
              trade: trade.get(key) ?? 0,
              owned: owned.get(key) ?? 0,
              /** The printing on the list if we have it, else one the user owns, else any. */
              card:
                cards.find((p) => same(p.setCode, line.setCode) && same(p.collectorNumber, line.collectorNumber)) ??
                cards.find((p) => p.quantity > 0) ??
                cards[0] ??
                null,
            }
          }),
        },
        200,
      )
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
    const [official, custom, owned, favorites, sizes] = await Promise.all([
      catalog.listPrecons(game),
      readItems(userId, 'custom_precon'),
      readItems(userId, 'precon_owned'),
      readItems(userId, 'fav_precon'),
      catalog.countPreconCards(),
    ])
    for (const [id, deck] of custom) sizes.set(id, deck.cards.reduce((n, card) => n + card.quantity, 0))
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
          universesBeyond: isUniversesBeyond(p.game, p.setCode, p.name),
          /** Null until someone has opened the deck and its cards are known. */
          cardCount: sizes.get(p.id) ?? null,
        })),
      },
      200,
    )
  })
  /** Stores a deck the user typed in, one "3 Card Name" per line, and optionally adds it to the collection. */
  .post(
    '/precons',
    validate(
      'json',
      z.object({
        game: gameSchema,
        name: text.min(1, 'Give the precon a name.'),
        category: text,
        releaseYear: z.number().int().min(1990).max(2100),
        decklist: z.string().max(100_000),
        addToCollection: z.boolean(),
      }),
    ),
    async (c) => {
      const { game, name, category, releaseYear, decklist, addToCollection } = c.req.valid('json')
      const cards = parseDecklist(decklist)
      if (cards.length === 0) return c.json({ error: 'Add at least one card to the decklist.' }, 400)
      if (cards.length > 2000) return c.json({ error: 'That decklist is too long.' }, 400)
      const shortId = randomBytes(4).toString('hex')
      const id = `precon:custom:${shortId}`
      const deck: ItemData<'custom_precon'> = {
        setId: `custom:${game === 'MTG' ? 'mtg' : 'ygo'}:${shortId}`,
        name,
        game,
        category: category || 'Custom Precon',
        releaseYear,
        setCode: `PRE-${shortId}`.toUpperCase().slice(0, 8),
        description: `Custom preconstructed deck (${cards.reduce((n, card) => n + card.quantity, 0)} cards).`,
        cards,
      }
      const userId = c.get('user').id
      await mutateItems(userId, async (tx) => [
        { kind: 'custom_precon', key: id, data: deck },
        ...(addToCollection ? await ownedPreconChanges(tx, userId, id, customCards(deck), 1) : []),
      ])
      return c.json({ id }, 201)
    },
  )
  .get('/precons/:id/cards', async (c) => {
    const userId = c.get('user').id
    const deck = await findDeck(userId, c.req.param('id'))
    if (!deck) return c.json({ error: 'No such precon.' }, 404)
    const owned = await readItems(userId, 'collection', { keys: deck.cards.map((d) => d.card.id) })
    return c.json(
      {
        description: deck.description,
        cards: deck.cards.map((d) => ({ ...d.card, inDeck: d.quantity, quantity: owned.get(d.card.id)?.quantity ?? 0 })),
      },
      200,
    )
  })
  /** Adds one copy of a precon, with all its cards, to the collection, or takes one out. */
  .post('/precons/:id/owned', validate('json', z.object({ delta: z.literal([1, -1]) })), async (c) => {
    const userId = c.get('user').id
    const preconId = c.req.param('id')
    const { delta } = c.req.valid('json')
    const deck = await findDeck(userId, preconId)
    if (!deck?.cards.length) return c.json({ error: 'This deck has no card list yet.' }, 404)
    await mutateItems(userId, (tx) => ownedPreconChanges(tx, userId, preconId, deck.cards, delta))
    return c.json({ ok: true }, 200)
  })
