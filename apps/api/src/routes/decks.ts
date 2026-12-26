import { Hono } from 'hono'
import { z } from 'zod'
import type { AuthEnv } from '../auth.js'
import { addDeck, changeDeck, changeDeckCard, deckSettings, deleteDeck, findDeckOf, listDecks, openDeck } from '../decks.js'
import { findMetaDeck, gameOfDeck } from '../meta.js'
import { validate } from '../validate.js'
import { gameSchema } from './catalog.js'

const id = validate('param', z.object({ id: z.uuid() }))
const section = z.enum(['commander', 'main', 'extra', 'side'])

/** Decks that users build. The tournament decks of before are at /decks/:id, see me.ts. */
export const deckRoutes = new Hono<AuthEnv>()
  .get('/', validate('query', z.object({ game: gameSchema })), async (c) => c.json(await listDecks(c.get('user'), c.req.valid('query').game), 200))
  .post(
    '/',
    validate(
      'json',
      deckSettings.extend({
        id: z.uuid(),
        game: gameSchema,
        /** Its cards, one "3 Card Name" per line. */
        text: z.string().max(100_000).optional(),
        /** A tournament deck, or a deck of a user, to start from. */
        copyOf: z.string().max(300).optional(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id
      const { copyOf, ...deck } = c.req.valid('json')
      if (!copyOf) return c.json({ unknown: await addDeck(userId, deck) }, 201)
      const other = await findDeckOf(copyOf, userId)
      const from = other ? { game: other.deck.game, cards: other.deck.cards } : await findMetaDeck(copyOf).then((d) => d && { game: gameOfDeck(copyOf), cards: d.cards })
      if (!from || from.game !== deck.game) return c.json({ error: 'No such deck.' }, 404)
      const cards = from.cards.map(({ section, name, cardType, imageUrl, quantity }) => ({ section, name, cardType, imageUrl, quantity }))
      return c.json({ unknown: await addDeck(userId, { ...deck, text: undefined, cards }) }, 201)
    },
  )
  .get('/:id', id, async (c) => {
    const deck = await openDeck(c.req.valid('param').id, c.get('user').id)
    return deck ? c.json(deck, 200) : c.json({ error: 'No such deck.' }, 404)
  })
  .patch('/:id', id, validate('json', deckSettings.partial()), async (c) => {
    await changeDeck(c.get('user').id, c.req.valid('param').id, c.req.valid('json'))
    return c.json({ ok: true }, 200)
  })
  .delete('/:id', id, async (c) => {
    await deleteDeck(c.get('user').id, c.req.valid('param').id)
    return c.json({ ok: true }, 200)
  })
  /** Without a section, the card goes to the main or extra deck, whichever it belongs in. */
  .post(
    '/:id/cards',
    id,
    validate('json', z.object({ section: section.nullable(), name: z.string().trim().min(1).max(500), delta: z.number().int().min(-250).max(250) })),
    async (c) => {
      await changeDeckCard(c.get('user').id, c.req.valid('param').id, c.req.valid('json'))
      return c.json({ ok: true }, 200)
    },
  )
