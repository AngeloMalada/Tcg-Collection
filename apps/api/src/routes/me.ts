import { waitUntil } from '@vercel/functions'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { block, report, unblock } from '../blocks.js'
import { alertNews, alertsOf, setAlerts } from '../alerts.js'
import { type AuthEnv, deleteUser, requireUser } from '../auth.js'
import { findHeld, shownPrice } from '../holdings.js'
import { lastImport, importCards, undoImport } from '../imports.js'
import { limit } from '../limits.js'
import { addCustomPrecon, deleteCustomPrecon, ownedPreconChanges, replaceCustomPrecon } from '../custom-precons.js'
import * as catalog from '../catalog.js'
import { copiesOf, copyKind } from '../copies.js'
import { isUniversesBeyond } from '../categories.js'
import {
  anyVersionKey,
  type Change,
  changeSchema,
  collectionChanges,
  type ItemData,
  listCardKey,
  listSettings,
  mutateItems,
  plainCopies,
  readItems,
  syncItems,
} from '../items.js'
import { db, type Tx } from '../db.js'
import { findDeckOf } from '../decks.js'
import { addFriend, findFriend, friendsOf, removeFriend } from '../friends.js'
import { chatsOf, deleteMessage, LONGEST_MESSAGE, markRead, readMessages, sendMessage } from '../chat.js'
import { chatTag, CURSOR, friendTag, news, tellOfFriend, tellOfMessage } from '../news.js'
import { markTagSeen } from '../notifications.js'
import { priceHistory } from '../history.js'
import * as lists from '../lists.js'
import { briefCardsById, cardStates, customCards, setNames } from '../lists.js'
import { findMetaDeck, gameOfDeck, listFromDeck, withOwned } from '../meta.js'
import type { CardRow, Game } from '../schema.js'
import { nameKey } from '../names.js'
import { portfolio } from '../portfolio.js'
import { addPurchase, cardPurchases, removePurchase } from '../purchases.js'
import { hasPremium } from '../tiers.js'
import { publicPushKey, pushTarget, subscribe, unsubscribe } from '../push.js'
import { trade } from '../trade.js'
import { toCsv } from '../transfer.js'
import { validate } from '../validate.js'
import { gameSchema, searchSchema } from './catalog.js'
import { copyRoutes } from './copies.js'
import { deckRoutes } from './decks.js'
import { notificationRoutes } from './notifications.js'
import { tradeRoutes } from './trades.js'

/** A deck from the catalog or one of the user's own. */
async function findDeck(userId: string, preconId: string) {
  const custom = (await readItems(userId, 'custom_precon', { keys: [preconId] })).get(preconId)
  if (custom) return { description: custom.description, cards: customCards(custom) }
  const official = await catalog.getPreconWithCards(preconId)
  return official && { description: official.precon.description, cards: official.cards }
}

/** One of the user's own lists; anything else ends the request with 404. */
async function ownList(tx: Tx | typeof db, userId: string, id: string) {
  const list = (await readItems(userId, 'card_list', { keys: [id], tx })).get(id)
  if (!list) throw new HTTPException(404, { message: 'You have no such list.' })
  return list
}

/** A friend of the user; anyone else ends the request with 404. */
async function friendOf(userId: string, name: string) {
  const friend = await findFriend(userId, name)
  if (!friend) throw new HTTPException(404, { message: 'You are not friends.' })
  return friend
}

/** Null turns the alerts off. */
const percent = z.number().int().min(1, 'Choose at least 1%.').max(1000, 'Choose at most 1000%.').nullable()
const delta = z.number().int().min(-1000).max(1000)
/** Usernames. */
const people = z.array(z.string().max(100)).max(500)
const byGame = validate('query', z.object({ game: gameSchema }))
const text = z.string().trim().max(500)
const importedKind = copyKind.omit({ binderId: true }).extend({ quantity: z.number().int().min(1).max(100_000) })
const customDeck = z.object({
  game: gameSchema,
  name: text.min(1, 'Give the precon a name.'),
  category: text,
  releaseYear: z.number().int().min(1990).max(2100),
  decklist: z.string().max(100_000),
})

/** Everything about the signed-in user: device sync, and the ready-made views the web app shows. */
export const meRoutes = new Hono<AuthEnv>()
  /** Before the check for a user, so that a deletion that got stuck halfway can be repeated. */
  .delete('/', async (c) => ((await deleteUser(c)) ? c.json({ ok: true }, 200) : c.json({ error: 'Please sign in again.' }, 401)))
  .use(requireUser)
  .route('/', copyRoutes)
  .route('/', notificationRoutes)
  .route('/built-decks', deckRoutes)
  .route('/trades', tradeRoutes)

  .get('/', (c) => c.json({ ...c.get('user'), premium: hasPremium(c.get('user').tier) }, 200))

  .post(
    '/sync',
    validate('json', z.object({ since: z.number().int().min(0), changes: z.array(changeSchema).max(5000), batch: z.uuid().optional() })),
    async (c) => {
      const { since, changes, batch } = c.req.valid('json')
      const result = await syncItems(c.get('user').id, since, changes, batch)
      const cardIds = changes.flatMap((ch) =>
        !ch.data ? [] : ch.kind === 'collection' ? [ch.key] : (ch.kind === 'list' || ch.kind === 'list_card') && ch.data.cardId ? [ch.data.cardId] : [],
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
    const cards = unique ? await catalog.getBriefCards([...owned.keys()]) : new Map<string, catalog.BriefCard>()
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
    const [cards, favorites, precons] = await Promise.all([
      briefCardsById(userId, [...owned.keys()]),
      readItems(userId, 'fav_card'),
      readItems(userId, 'precon_owned'),
    ])
    const missing = [...owned.keys()].filter((id) => !cards.has(id))
    if (missing.length > 0) waitUntil(catalog.loadMissingCards(missing))
    const shown = [...owned]
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .flatMap(([id]) => cards.get(id) ?? [])
      .filter((card) => card.game === game)
    const [setName, held] = await Promise.all([
      setNames(userId, shown),
      findHeld(game, shown, owned),
    ])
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
        cards: shown
          .map((card, i) => ({
            ...card,
            ...setName(card.setId),
            quantity: held[i]!.quantity,
            foilQuantity: held[i]!.foil,
            favorite: favorites.has(card.id),
            price: shownPrice(held[i]!),
          }))
          .sort((a, b) => Number(b.favorite) - Number(a.favorite)),
      },
      200,
    )
  })
  /** What the collection is worth, and was in the last [days]; since the beginning without. */
  .get(
    '/portfolio',
    validate('query', z.object({ game: gameSchema, days: z.coerce.number().int().min(1).max(3650).optional(), top: z.coerce.number().int().min(0).optional() })),
    async (c) => {
      const { game, days, top } = c.req.valid('query')
      return c.json(await portfolio(c.get('user').id, game, days, top), 200)
    },
  )
  /** What a card costs, and cost since someone first had, wanted or opened it. */
  .get('/cards/:id/prices', async (c) => {
    const prices = await priceHistory(c.req.param('id'))
    return prices ? c.json(prices, 200) : c.json({ error: 'No such card.' }, 404)
  })
  /** What the user paid for a card, and gained or lost with it. */
  .get('/cards/:id/purchases', async (c) => {
    const found = await cardPurchases(c.get('user').id, c.req.param('id'))
    return found ? c.json(found, 200) : c.json({ error: 'No such card.' }, 404)
  })
  .post(
    '/cards/:id/purchases',
    validate(
      'json',
      z.object({
        copies: z.number().int().min(1, 'Enter at least 1 copy.').max(100_000, 'That is too many copies.'),
        /** Of one copy. */
        price: z.number().min(0, 'The price cannot be negative.').max(1_000_000, 'That price is too high.'),
      }),
    ),
    async (c) => {
      const [userId, cardId] = [c.get('user').id, c.req.param('id')]
      if (!(await catalog.getCards([cardId])).has(cardId)) return c.json({ error: 'No such card.' }, 404)
      await addPurchase(userId, cardId, c.req.valid('json'))
      return c.json({ ok: true }, 200)
    },
  )
  .delete('/purchases/:id', validate('param', z.object({ id: z.coerce.number().int().positive().max(2 ** 31 - 1) })), async (c) => {
    await removePurchase(c.get('user').id, c.req.valid('param').id)
    return c.json({ ok: true }, 200)
  })

  /** From how many percent on the user is told about a price change, and about which they were lately. */
  .get('/alerts', async (c) => c.json({ ...(await alertsOf(c.get('user').id)), pushKey: await publicPushKey() }, 200))
  .put('/alerts', validate('json', z.object({ collection: percent, wants: percent })), async (c) => {
    await setAlerts(c.get('user').id, c.req.valid('json'))
    return c.json({ ok: true }, 200)
  })
  /** For version 1.20 and 1.21 of the Android app, which only know of alerts. */
  .get('/alerts/news', validate('query', z.object({ after: z.coerce.number().int().min(0) })), async (c) =>
    c.json(await alertNews(c.get('user').id, c.req.valid('query').after), 200),
  )
  /** What to notify the user of since [cursor], for apps that cannot be sent a push message (see news.ts). */
  .get('/news', validate('query', z.object({ cursor: z.string().regex(CURSOR).optional() })), async (c) =>
    c.json(await news(c.get('user').id, c.req.valid('query').cursor), 200),
  )
  /** The key browsers need to let this server notify them. */
  .get('/push', async (c) => c.json({ key: await publicPushKey() }, 200))
  /** A browser that wants to show the notifications, as it describes itself. */
  .post('/push', validate('json', pushTarget), async (c) => {
    await subscribe(c.get('user').id, c.req.valid('json'))
    return c.json({ ok: true }, 200)
  })
  .post('/push/remove', validate('json', z.object({ endpoint: z.string().max(2000) })), async (c) => {
    await unsubscribe(c.get('user').id, c.req.valid('json').endpoint)
    return c.json({ ok: true }, 200)
  })

  /** The cards of a game as a CSV file. */
  .get('/export', byGame, async (c) => {
    const userId = c.get('user').id
    const owned = await readItems(userId, 'collection')
    const cards = await briefCardsById(userId, [...owned.keys()])
    const [setName, copies] = await Promise.all([setNames(userId, cards.values()), copiesOf(userId)])
    const rows = [...cards.values()]
      .filter((card) => card.game === c.req.valid('query').game)
      .flatMap((card) => {
        // One row for each kind, wherever the copies are.
        const kinds = Map.groupBy(copies.get(card.id) ?? [], (g) => `${g.foil} ${g.condition} ${g.language}`)
        return [...kinds.values()].map((same) => ({ ...card, ...setName(card.setId), ...same[0]!, quantity: same.reduce((sum, g) => sum + g.quantity, 0) }))
      })
      .sort((a, b) => a.setCode.localeCompare(b.setCode) || a.collectorNumber.localeCompare(b.collectorNumber))
    return c.body(toCsv(rows), 200, { 'Content-Type': 'text/csv; charset=utf-8' })
  })
  /** Adds the cards of a file to the collection, or with [replace] takes over how many of each it says there are. */
  .post(
    '/import',
    validate(
      'json',
      z.object({
        cards: z.array(z.object({ id: z.string().min(1).max(500), quantity: z.number().int().min(1).max(100_000), foilQuantity: z.number().int().min(0).max(100_000).optional(), kinds: z.array(importedKind).max(200).optional() })).max(10_000),
        replace: z.boolean(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id
      const { cards, replace } = c.req.valid('json')
      await importCards(userId, cards, replace)
      return c.json({ ok: true }, 200)
    },
  )
  /** The import that can still be taken back; null if there is none. */
  .get('/import', async (c) => c.json({ last: await lastImport(c.get('user').id) }, 200))
  .post('/import/undo', async (c) =>
    (await undoImport(c.get('user').id)) ? c.json({ ok: true }, 200) : c.json({ error: 'There is no import to undo.' }, 404),
  )
  /** Adds or takes away copies; without [foil], those that are not foil go first. */
  .post('/collection', validate('json', z.object({ cardId: z.string().min(1).max(500), delta, foil: z.boolean().optional() })), async (c) => {
    const userId = c.get('user').id
    const { cardId, delta, foil } = c.req.valid('json')
    await mutateItems(userId, async (tx) => {
      if (!foil) return collectionChanges(tx, userId, new Map([[cardId, plainCopies(delta)]]))
      const foils = (await readItems(userId, 'collection', { keys: [cardId], tx })).get(cardId)?.foilQuantity ?? 0
      const copies = Math.max(delta, -foils) // never takes one that is not foil
      return copies === 0 ? [] : collectionChanges(tx, userId, new Map([[cardId, { quantity: copies, foil: copies }]]))
    })
    return c.json({ ok: true }, 200)
  })

  /** Cards of any version by name, with how many copies the user has. */
  .get('/cards', limit('search', 240), validate('query', searchSchema), async (c) => {
    const { game, q } = c.req.valid('query')
    const [{ cards }, owned] = await Promise.all([
      catalog.searchCards(game, q),
      lists.ownedByName(c.get('user').id, game),
    ])
    return c.json({ cards: cards.map((card) => ({ ...card, owned: owned.get(nameKey(card.name)) ?? 0 })) }, 200)
  })

  .get('/printings', limit('search', 240), validate('query', z.object({ game: gameSchema, name: text.min(1) })), async (c) => {
    const { game, name } = c.req.valid('query')
    const printings = await catalog.findPrintings(game, name)
    const stateOf = await cardStates(c.get('user').id, printings.map((p) => p.card.id))
    return c.json({ printings: printings.map((p) => {
      const { quantity, foilQuantity, favorite } = stateOf(p.card.id)
      return { ...p, owned: quantity, foilQuantity, favorite }
    }) }, 200)
  })

  /** The user's lists for a game, and all lists of others that concern them. */
  .get('/lists', byGame, async (c) => {
    const user = c.get('user')
    const [own, others] = await Promise.all([
      lists.ownLists(user, c.req.valid('query').game),
      lists.othersLists(user.id),
    ])
    return c.json({ own, ...others }, 200)
  })
  .post(
    '/lists',
    validate(
      'json',
      listSettings.extend({
        id: z.uuid(),
        people,
        /** Puts the cards of a deck on the new list, one of a tournament or of a user. With missingOnly it shows those the user lacks, now and later. */
        deck: z.object({ id: z.string().max(300), missingOnly: z.boolean() }).optional(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id
      const { id, people, deck, ...settings } = c.req.valid('json')
      const built = deck && (await findDeckOf(deck.id, userId))
      const from = built ? built.deck : deck && (await findMetaDeck(deck.id))
      if (deck && (!from || settings.game !== (built?.deck.game ?? gameOfDeck(deck.id)))) return c.json({ error: 'No such deck.' }, 404)
      const cards = from ? listFromDeck(from.cards) : []
      const missingOnly = deck?.missingOnly || undefined
      const now = Date.now()
      await mutateItems(userId, async () => [
        { kind: 'card_list', key: id, data: { ...settings, createdAt: now, missingOnly } },
        ...cards.map(({ name, quantity }): Change => {
          const entryKey = anyVersionKey(settings.game, name)
          const data = { listId: id, entryKey, foil: false, cardId: null, cardName: name, quantity, updatedAt: now }
          return { kind: 'list_card', key: listCardKey(id, false, entryKey), data }
        }),
      ])
      await lists.shareWith(id, userId, people)
      return c.json({ ok: true }, 201)
    },
  )
  /** A tournament deck, with how many copies of its cards the user has. */
  .get('/decks/:id', async (c) => {
    const [deck, owned] = await Promise.all([
      findMetaDeck(c.req.param('id')),
      lists.ownedByName(c.get('user').id, gameOfDeck(c.req.param('id'))),
    ])
    if (!deck) return c.json({ error: 'No such deck.' }, 404)
    return c.json({ ...deck, cards: withOwned(deck.cards, owned).map(({ card: _, ...card }) => card) }, 200)
  })
  .patch('/lists/:id', validate('json', listSettings.omit({ game: true }).partial()), async (c) => {
    const userId = c.get('user').id
    const key = c.req.param('id')
    await mutateItems(userId, async (tx) => {
      const list = await ownList(tx, userId, key)
      return [{ kind: 'card_list', key, data: { ...list, ...c.req.valid('json') } }]
    })
    return c.json({ ok: true }, 200)
  })
  .delete('/lists/:id', async (c) => {
    const userId = c.get('user').id
    const key = c.req.param('id')
    await mutateItems(userId, async (tx): Promise<Change[]> => {
      await ownList(tx, userId, key)
      const cards = [...(await readItems(userId, 'list_card', { tx }))].filter(([, card]) => card.listId === key)
      return [
        { kind: 'card_list', key, data: null },
        ...cards.map(([card]): Change => ({ kind: 'list_card', key: card, data: null })),
      ]
    })
    return c.json({ ok: true }, 200)
  })
  .post(
    '/lists/:id/cards',
    validate(
      'json',
      z.object({
        foil: z.boolean(),
        /** Null for any version of the card. */
        cardId: z.string().min(1).max(500).nullable(),
        cardName: z.string().trim().min(1).max(500),
        delta,
      }),
    ),
    async (c) => {
      const userId = c.get('user').id
      const listId = c.req.param('id')
      const { delta, ...card } = c.req.valid('json')
      const list = await ownList(db, userId, listId)
      const { game } = list
      // What the user has is part of the number on such a list, so [delta] comes on top of it.
      const owned = lists.followsCollection(list, card)
        ? ((await lists.ownedByName(userId, game)).get(nameKey(card.cardName)) ?? 0)
        : 0
      await mutateItems(userId, async (tx): Promise<Change[]> => {
        const entryKey = card.cardId ?? anyVersionKey(game, card.cardName)
        const key = listCardKey(listId, card.foil, entryKey)
        const existing = (await readItems(userId, 'list_card', { keys: [key], tx })).get(key)
        const quantity = Math.max(existing?.quantity ?? 0, owned) + delta
        const data = quantity > 0 ? { listId, entryKey, ...card, quantity, updatedAt: Date.now() } : null
        return [{ kind: 'list_card', key, data }]
      })
      return c.json({ ok: true }, 200)
    },
  )
  /** Who may see a list while it is private. */
  .get('/lists/:id/people', async (c) => {
    await ownList(db, c.get('user').id, c.req.param('id'))
    return c.json({ people: await lists.sharedWith(c.req.param('id')) }, 200)
  })
  .put(
    '/lists/:id/people',
    validate('json', z.object({ people })),
    async (c) => {
      const userId = c.get('user').id
      await ownList(db, userId, c.req.param('id'))
      await lists.shareWith(c.req.param('id'), userId, c.req.valid('json').people)
      return c.json({ ok: true }, 200)
    },
  )
  /** Other users, to share a list with. */
  .get('/people', limit('people', 40), validate('query', z.object({ q: z.string().trim().max(100) })), async (c) =>
    c.json({ people: await lists.findPeople(c.get('user').id, c.req.valid('query').q) }, 200),
  )

  // Friends, by username
  .get('/friends', async (c) => {
    const userId = c.get('user').id
    const [friends, chats] = await Promise.all([friendsOf(userId), chatsOf(userId)])
    return c.json({ ...friends, chats }, 200)
  })
  .put('/friends/:name', async (c) => {
    const user = c.get('user')
    const result = await addFriend(user.id, c.req.param('name'))
    if (result === 'missing') return c.json({ error: 'Nobody has this username.' }, 404)
    if (result === 'self') return c.json({ error: 'That is you.' }, 400)
    if (result === 'blocked') return c.json({ error: 'You blocked them. Unblock them first.' }, 400)
    if (result === 'too many') return c.json({ error: 'Too many of your requests are unanswered. Take some back first.' }, 400)
    const { tell, ...added } = result
    await markTagSeen(user.id, friendTag(added.username))
    if (tell) waitUntil(tellOfFriend(tell, user.username, added.state))
    return c.json(added, 200)
  })
  .delete('/friends/:name', async (c) => {
    await removeFriend(c.get('user'), c.req.param('name'))
    return c.json({ ok: true }, 200)
  })
  .put('/blocked/:name', async (c) =>
    (await block(c.get('user').id, c.req.param('name'))) ? c.json({ ok: true }, 200) : c.json({ error: 'Nobody has this username.' }, 404),
  )
  .delete('/blocked/:name', async (c) => {
    await unblock(c.get('user').id, c.req.param('name'))
    return c.json({ ok: true }, 200)
  })
  .post('/reports', validate('json', z.object({ name: z.string().max(100), reason: z.string().trim().min(1, 'Say what is wrong.').max(1000) })), async (c) => {
    const { name, reason } = c.req.valid('json')
    const result = await report(c.get('user').id, name, reason)
    if (result === 'missing') return c.json({ error: 'Nobody has this username.' }, 404)
    if (result === 'too many') return c.json({ error: 'You reported a lot today. Please continue tomorrow.' }, 429)
    return c.json({ ok: true }, 201)
  })
  /** The lists of a friend that the user may see. */
  .get('/friends/:name', async (c) => {
    const friend = await friendOf(c.get('user').id, c.req.param('name'))
    return c.json({ username: friend.username, lists: await lists.listsOfFriend(friend, c.get('user').id) }, 200)
  })
  /** What the two wrote each other. */
  .get('/friends/:name/messages', validate('query', z.object({ before: z.coerce.number().int().positive().optional() })), async (c) => {
    const friend = await friendOf(c.get('user').id, c.req.param('name'))
    return c.json(await readMessages(c.get('user').id, friend.id, c.req.valid('query').before), 200)
  })
  .post(
    '/friends/:name/messages',
    validate('json', z.object({ text: z.string().trim().min(1, 'Write something first.').max(LONGEST_MESSAGE, 'That message is too long.') })),
    async (c) => {
      const user = c.get('user')
      const friend = await friendOf(user.id, c.req.param('name'))
      const message = await sendMessage(user.id, friend.id, c.req.valid('json').text)
      if (!message) return c.json({ error: 'You are writing very fast. Wait a minute.' }, 429)
      waitUntil(tellOfMessage(friend.id, user.username, message.text))
      return c.json(message, 201)
    },
  )
  .delete('/messages/:id', validate('param', z.object({ id: z.coerce.number().int().positive().max(2 ** 31 - 1) })), async (c) => {
    await deleteMessage(c.get('user').id, c.req.valid('param').id)
    return c.json({ ok: true }, 200)
  })
  /** The user has seen the friend's messages up to [last]. */
  .put('/friends/:name/read', validate('json', z.object({ last: z.number().int().positive().max(2 ** 31 - 1) })), async (c) => {
    const friend = await friendOf(c.get('user').id, c.req.param('name'))
    await markRead(c.get('user').id, friend.id, c.req.valid('json').last)
    await markTagSeen(c.get('user').id, chatTag(friend.username))
    return c.json({ ok: true }, 200)
  })
  /** The cards the two could trade. */
  .get('/friends/:name/trade', byGame, async (c) => {
    const friend = await friendOf(c.get('user').id, c.req.param('name'))
    return c.json(await trade(c.get('user').id, friend.id, c.req.valid('query').game), 200)
  })

  .put('/following/:id', async (c) => {
    const userId = c.get('user').id
    const list = await lists.openList(c.req.param('id'), userId)
    if (list === 'missing') return c.json({ error: 'This list does not exist any more.' }, 404)
    if (list === 'private') return c.json({ error: 'This is a private list.' }, 403)
    if (list.ownerId === userId) return c.json({ error: 'This is your own list.' }, 400)
    await lists.follow(list.id, userId)
    return c.json({ ok: true }, 200)
  })
  .delete('/following/:id', async (c) => {
    await lists.unfollow(c.req.param('id'), c.get('user').id)
    return c.json({ ok: true }, 200)
  })

  /** How many copies of a printing (not foil) are on each of the user's lists for its game. */
  .get('/cards/:id/lists', byGame, async (c) => {
    const user = c.get('user')
    const [own, cards] = await Promise.all([
      lists.ownLists(user, c.req.valid('query').game),
      readItems(user.id, 'list_card'),
    ])
    return c.json(
      {
        lists: own.map(({ id, name, type }) => ({
          id,
          name,
          type,
          quantity: cards.get(listCardKey(id, false, c.req.param('id')))?.quantity ?? 0,
        })),
      },
      200,
    )
  })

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
  .post('/precons', validate('json', customDeck.extend({ addToCollection: z.boolean() })), async (c) => {
    const { addToCollection, ...deck } = c.req.valid('json')
    return c.json({ id: await addCustomPrecon(c.get('user').id, deck, addToCollection) }, 201)
  })
  /** Changes a deck the user typed in. It gets a new id, see custom-precons.ts. */
  .put('/precons/:id', validate('json', customDeck), async (c) => {
    const id = await replaceCustomPrecon(c.get('user').id, c.req.param('id'), c.req.valid('json'))
    return id ? c.json({ id }, 200) : c.json({ error: 'You have no such precon.' }, 404)
  })
  /** Deletes a deck the user typed in, and its cards: they exist nowhere else. */
  .delete('/precons/:id', async (c) =>
    (await deleteCustomPrecon(c.get('user').id, c.req.param('id'))) ? c.json({ ok: true }, 200) : c.json({ error: 'You have no such precon.' }, 404),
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
