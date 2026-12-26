import { Hono } from 'hono'
import { z } from 'zod'
import type { AuthEnv } from '../auth.js'
import { deleteTrade, newTrade, recordTrade, tradesOf } from '../trades.js'
import { validate } from '../validate.js'
import { gameSchema } from './catalog.js'

export const numericId = validate('param', z.object({ id: z.coerce.number().int().positive().max(2 ** 31 - 1) }))

export const tradeRoutes = new Hono<AuthEnv>()
  .get('/', validate('query', z.object({ game: gameSchema })), async (c) => c.json(await tradesOf(c.get('user').id, c.req.valid('query').game), 200))
  /** Records a trade, or a sale if nothing but money came in, and changes the collection accordingly. */
  .post('/', validate('json', newTrade), async (c) => c.json({ id: await recordTrade(c.get('user').id, c.req.valid('json')) }, 201))
  /** With [undo], the cards go back too. */
  .delete('/:id', numericId, validate('query', z.object({ undo: z.enum(['true', 'false']) })), async (c) =>
    (await deleteTrade(c.get('user').id, c.req.valid('param').id, c.req.valid('query').undo === 'true'))
      ? c.json({ ok: true }, 200)
      : c.json({ error: 'You have no such trade.' }, 404),
  )
