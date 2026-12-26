import { Hono } from 'hono'
import { z } from 'zod'
import type { AuthEnv } from '../auth.js'
import { clearNotifications, countUnseen, markSeen, notificationsOf } from '../notifications.js'
import { profileSettings, profileSettingsOf, setProfile } from '../profiles.js'
import { addTarget, priceTarget, removeTarget, targetsOf } from '../targets.js'
import { validate } from '../validate.js'
import { gameSchema } from './catalog.js'
import { numericId } from './trades.js'

/** What the user is told, the prices they wait for, and their public page. */
export const notificationRoutes = new Hono<AuthEnv>()
  .get('/notifications', async (c) => c.json(await notificationsOf(c.get('user').id), 200))
  .get('/notifications/unseen', async (c) => c.json({ unseen: await countUnseen(c.get('user').id) }, 200))
  /** The user has seen those up to [last]. */
  .put('/notifications/seen', validate('json', z.object({ last: z.number().int().positive().max(2 ** 31 - 1) })), async (c) => {
    await markSeen(c.get('user').id, c.req.valid('json').last)
    return c.json({ ok: true }, 200)
  })
  .delete('/notifications', async (c) => {
    await clearNotifications(c.get('user').id)
    return c.json({ ok: true }, 200)
  })

  .get('/targets', validate('query', z.object({ game: gameSchema.optional(), cardId: z.string().max(500).optional() })), async (c) =>
    c.json({ targets: await targetsOf(c.get('user').id, c.req.valid('query')) }, 200),
  )
  .post('/targets', validate('json', priceTarget.extend({ cardId: z.string().min(1).max(500) })), async (c) => {
    const { cardId, ...target } = c.req.valid('json')
    const result = await addTarget(c.get('user').id, cardId, target)
    if (result === 'missing') return c.json({ error: 'No such card.' }, 404)
    if (result === 'too many') return c.json({ error: 'You wait for too many prices. Remove some first.' }, 400)
    if (result !== 'ok') return c.json({ error: `It costs €${result.now.toFixed(2)} already.` }, 400)
    return c.json({ ok: true }, 201)
  })
  .delete('/targets/:id', numericId, async (c) => {
    await removeTarget(c.get('user').id, c.req.valid('param').id)
    return c.json({ ok: true }, 200)
  })

  .get('/profile', async (c) => c.json({ username: c.get('user').username, ...(await profileSettingsOf(c.get('user').id)) }, 200))
  .put('/profile', validate('json', profileSettings), async (c) => {
    await setProfile(c.get('user').id, c.req.valid('json'))
    return c.json({ ok: true }, 200)
  })
