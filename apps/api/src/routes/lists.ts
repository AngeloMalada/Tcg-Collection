import { Hono } from 'hono'
import { findUser } from '../auth.js'
import { limit } from '../limits.js'
import { isFollowing, listEntries, openList } from '../lists.js'

/** Lists by id, for whoever has the link: signed in or not. */
export const listRoutes = new Hono().use(limit('lists', 600)).get('/:id', async (c) => {
  const user = await findUser(c)
  const list = await openList(c.req.param('id').toLowerCase(), user?.id)
  if (list === 'missing') return c.json({ error: 'This list does not exist any more.' }, 404)
  if (list === 'private') return c.json({ error: 'This is a private list.', signedIn: user !== undefined }, 403)
  const { id, name, game, type, owner, missingOnly = false } = list
  const [entries, following] = await Promise.all([
    listEntries(list, user?.id),
    user ? isFollowing(id, user.id) : false,
  ])
  return c.json(
    {
      list: { id, name, game, type, public: list.public, owner, mine: list.ownerId === user?.id, following, missingOnly },
      signedIn: user !== undefined,
      entries,
    },
    200,
  )
})
