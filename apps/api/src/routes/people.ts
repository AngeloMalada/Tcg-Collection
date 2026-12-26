import { Hono } from 'hono'
import { findUser } from '../auth.js'
import { openDeck } from '../decks.js'
import { limit } from '../limits.js'
import { profileOf } from '../profiles.js'

/** The pages people share, and their public decks, for whoever has the link: signed in or not. */
export const peopleRoutes = new Hono()
  .use(limit('people-pages', 600))
  .get('/:name', async (c) => {
    const user = await findUser(c)
    const profile = await profileOf(c.req.param('name'), user?.id)
    return profile ? c.json({ ...profile, signedIn: user !== undefined }, 200) : c.json({ error: 'There is no such page.' }, 404)
  })
  .get('/decks/:id', async (c) => {
    const user = await findUser(c)
    const deck = await openDeck(c.req.param('id'), user?.id)
    return deck ? c.json({ ...deck, signedIn: user !== undefined }, 200) : c.json({ error: 'This deck is private or does not exist any more.' }, 404)
  })
