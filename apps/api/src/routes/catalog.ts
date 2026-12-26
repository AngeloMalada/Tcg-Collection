import { Hono } from 'hono'
import { z } from 'zod'
import * as catalog from '../catalog.js'
import { archetypeDecks, BANLISTS, DECK_SORTS, deckResults, findMetaDeck, magicFormats, magicRanking, ranking } from '../meta.js'
import { limit } from '../limits.js'
import { nameKey } from '../names.js'
import { findPrices, findSettledPrices } from '../prices.js'
import { matchRows, parseFile } from '../transfer.js'
import { validate } from '../validate.js'

const HOUR = 3600
export const gameSchema = z.enum(['YUGIOH', 'MTG'])
const text = z.string().trim().max(500)
export const sharedListSchema = z.object({
  game: gameSchema,
  /** A line may lack its name when it says which printing it is. */
  lines: z.array(z.object({ name: text, setCode: text.nullable(), collectorNumber: text.nullable() })).max(2000),
})
/** The text on a photo of one card, see scan.ts. */
export const scanSchema = z.object({
  game: gameSchema,
  lines: z
    .array(z.object({ text: z.string().max(300), x: z.number(), y: z.number(), height: z.number().min(0) }))
    .max(100),
})
export const pricesSchema = z.object({
  game: gameSchema,
  cards: z
    .array(z.object({ cardId: z.string().max(500).nullable(), name: z.string().max(500), foil: z.boolean() }))
    .max(500),
})
export const searchSchema = z.object({ game: gameSchema, q: z.string().trim().min(2).max(100) })
const resultsSchema = z.object({
  format: z.string().max(50).optional(),
  banlist: z.string().max(10).optional(),
  archetype: z.string().min(1).max(200).optional(),
  q: z.string().trim().max(100).default(''),
  top: z.coerce.number().int().min(1).max(64).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
  sort: z.enum(DECK_SORTS).default('new'),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
})
const byGame = validate('query', z.object({ game: gameSchema.optional() }))

/** The same for everybody, so Vercel's CDN may keep it; the device itself always revalidates. */
const cacheFor = (hours: number) =>
  `public, max-age=0, s-maxage=${hours * HOUR}, stale-while-revalidate=${24 * HOUR}`

/** Public, read-only card catalog. The web app asks for its visitors, so the general limit has room for many. */
export const catalogRoutes = new Hono()
  .use(limit('catalog', 600))
  .get('/sets', byGame, async (c) => {
    const { game } = c.req.valid('query')
    let sets = await catalog.listSets(game)
    if (sets.length === 0) {
      await catalog.refreshCatalog() // first request to an empty database
      sets = await catalog.listSets(game)
    }
    if (sets.length > 0) c.header('Cache-Control', cacheFor(1))
    return c.json({ sets }, 200)
  })
  .get('/sets/:id/cards', async (c) => {
    const found = await catalog.getSetWithCards(c.req.param('id'))
    if (!found) return c.json({ error: 'No such set.' }, 404)
    c.header('Cache-Control', cacheFor(24))
    return c.json(found, 200)
  })
  /** What the cards of a set cost on Cardmarket, by card id; those without a price are left out. */
  .get('/sets/:id/prices', async (c) => {
    const found = await catalog.getSetWithCards(c.req.param('id'))
    if (!found) return c.json({ error: 'No such set.' }, 404)
    const { set, cards } = found
    const prices = await findSettledPrices(set.game, cards.map(({ id, name }) => ({ cardId: id, name, foil: false })))
    c.header('Cache-Control', cacheFor(1))
    return c.json({ prices: Object.fromEntries(cards.flatMap((card, i) => (prices[i] ? [[card.id, prices[i]]] : []))) }, 200)
  })
  .get('/precons', byGame, async (c) => {
    const precons = await catalog.listPrecons(c.req.valid('query').game)
    if (precons.length > 0) c.header('Cache-Control', cacheFor(1))
    return c.json({ precons }, 200)
  })
  .get('/precons/:id/cards', async (c) => {
    const found = await catalog.getPreconWithCards(c.req.param('id'))
    if (!found) return c.json({ error: 'No such precon.' }, 404)
    if (found.cards.length > 0) c.header('Cache-Control', cacheFor(24))
    return c.json(found, 200)
  })
  .get(
    '/search',
    validate('query', searchSchema),
    async (c) => {
      const { game, q } = c.req.valid('query')
      const names = await catalog.searchNames(game, q)
      c.header('Cache-Control', cacheFor(24))
      return c.json({ names }, 200)
    },
  )
  /** Like /search, with a picture of each card. */
  .get('/cards', validate('query', searchSchema), async (c) => {
    const { game, q } = c.req.valid('query')
    const { cards, complete } = await catalog.searchCards(game, q)
    if (complete) c.header('Cache-Control', cacheFor(24))
    return c.json({ cards }, 200)
  })
  /** What is written on a card. */
  .get('/cards/:id/text', async (c) => {
    const card = (await catalog.getCards([c.req.param('id')])).get(c.req.param('id'))
    if (!card) return c.json({ error: 'No such card.' }, 404)
    c.header('Cache-Control', cacheFor(24))
    return c.json({ text: card.description }, 200)
  })
  .get(
    '/printings',
    validate('query', z.object({ game: gameSchema, name: z.string().trim().min(1).max(200) })),
    async (c) => {
      const { game, name } = c.req.valid('query')
      const printings = await catalog.findPrintings(game, name)
      c.header('Cache-Control', cacheFor(24))
      return c.json({ printings }, 200)
    },
  )
  /** The cards on a shared list, for people without an account. Entries keep the given order. */
  .post('/shared-list', limit('file', 20), validate('json', sharedListSchema), async (c) => {
    const { game, lines } = c.req.valid('json')
    const named = await catalog.nameLines(game, lines)
    const printings = await catalog.getCardsByName(game, named.filter((l) => !l.imageUrl).map((l) => l.name))
    const images = new Map(printings.filter((p) => p.imageUrl).map((p) => [nameKey(p.name), p.imageUrl]))
    return c.json(
      { entries: named.map((l) => ({ ...l, imageUrl: l.imageUrl ?? images.get(nameKey(l.name)) ?? null })) },
      200,
    )
  })
  /** The formats of Magic with tournament decks. */
  .get('/meta/formats', (c) => c.json({ formats: magicFormats() }, 200))
  /**
   * The archetypes that do best in tournaments, their decks, and the cards of a deck: those of a
   * [format] of Magic, or without one those of Yu-Gi-Oh!.
   */
  .get('/meta', validate('query', z.object({ format: z.string().max(50).optional() })), async (c) => {
    const { format } = c.req.valid('query')
    const found = format ? await magicRanking(format) : await ranking()
    if (!found) return c.json({ error: 'No such format.' }, 404)
    c.header('Cache-Control', cacheFor(1))
    return c.json(found, 200)
  })
  /** The banlists whose Yu-Gi-Oh! decks can be asked for, the latest first. */
  .get('/meta/banlists', (c) => c.json({ banlists: BANLISTS }, 200))
  /** Tournament decks of all archetypes or one, filtered and sorted, some at a time. */
  .get('/meta/results', validate('query', resultsSchema), async (c) => {
    const found = await deckResults(c.req.valid('query'))
    if (!found) return c.json({ error: 'No such results.' }, 404)
    const { isComplete, ...results } = found
    if (isComplete) c.header('Cache-Control', cacheFor(1))
    return c.json(results, 200)
  })
  .get('/meta/decks', validate('query', z.object({ archetype: z.string().min(1).max(200) })), async (c) => {
    const decks = await archetypeDecks(c.req.valid('query').archetype)
    if (!decks) return c.json({ error: 'No such archetype.' }, 404)
    c.header('Cache-Control', cacheFor(1))
    return c.json({ decks }, 200)
  })
  .get('/meta/decks/:id', async (c) => {
    const deck = await findMetaDeck(c.req.param('id'))
    if (!deck) return c.json({ error: 'No such deck.' }, 404)
    c.header('Cache-Control', cacheFor(24))
    return c.json(deck, 200)
  })
  .get('/cardmarket', validate('query', z.object({ cardId: z.string().min(1).max(200), exact: z.literal('1').optional() })), async (c) => {
    const { cardId, exact } = c.req.valid('query')
    const found = await catalog.findOnCardmarket(cardId, exact === '1')
    if (!found) return c.json({ error: 'No such card.' }, 404)
    c.header('Cache-Control', cacheFor(6))
    return c.json(found, 200)
  })
  /** What cards cost on Cardmarket, in the given order; null when that is not known (yet). */
  .post('/prices', validate('json', pricesSchema), async (c) => {
    const { game, cards } = c.req.valid('json')
    return c.json({ prices: await findPrices(game, cards) }, 200)
  })
  /** Reads a file with someone's cards (see transfer.ts), and tells which cards are in it. */
  .post('/import', limit('file', 20), validate('json', z.object({ game: gameSchema, text: z.string().max(3_000_000) })), async (c) => {
    const { game, text } = c.req.valid('json')
    const rows = parseFile(text)
    if (rows.length > 10_000) return c.json({ error: 'That is more than 10,000 lines. Please split the file.' }, 400)
    return c.json(await matchRows(game, rows), 200)
  })
  /** For someone facing a Yu-Gi-Oh! card in a language they do not read. */
  .post('/scan/english', limit('scan', 120), validate('json', scanSchema.pick({ lines: true })), async (c) =>
    c.json({ card: await catalog.findEnglish(c.req.valid('json').lines) }, 200),
  )
  .post('/scan', limit('scan', 120), validate('json', scanSchema), async (c) => {
    const { game, lines } = c.req.valid('json')
    return c.json(await catalog.identify(game, lines), 200)
  })
