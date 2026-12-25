import { timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { sendAlerts } from './alerts.js'
import { auth } from './auth.js'
import { refreshCatalog, reloadOwnedSets } from './catalog.js'
import { recordPrices } from './history.js'
import { refreshRanking } from './meta.js'
import { recordPortfolios } from './portfolio.js'
import { refreshMagicPrices } from './prices.js'
import { catalogRoutes } from './routes/catalog.js'
import { listRoutes } from './routes/lists.js'
import { meRoutes } from './routes/me.js'
import { pictureRoutes } from './routes/pictures.js'

const app = new Hono()

app.use(bodyLimit({ maxSize: 4 * 1024 * 1024 }))

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message || 'Bad request.' }, err.status)
  console.error(err)
  return c.json({ error: 'Something went wrong on the server. Please try again.' }, 500)
})
app.notFound((c) => c.json({ error: 'Not found.' }, 404))

/** Called daily by Vercel Cron (vercel.json), which sends CRON_SECRET as a bearer token. */
app.get('/cron/refresh-catalog', async (c) => {
  const expected = Buffer.from(`Bearer ${process.env.CRON_SECRET}`)
  const given = Buffer.from(c.req.header('Authorization') ?? '')
  if (!process.env.CRON_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return c.json({ error: 'Unauthorized.' }, 401)
  }
  const { errors } = await refreshCatalog()
  await reloadOwnedSets().catch((err) => {
    console.error('Outdated sets:', err)
    errors.push(String(err))
  })
  await refreshMagicPrices().catch((err) => {
    console.error('Price refresh:', err)
    errors.push(String(err))
  })
  await recordPortfolios().catch((err) => {
    console.error('Collection values:', err)
    errors.push(String(err))
  })
  await recordPrices().catch((err) => {
    console.error('Price history:', err)
    errors.push(String(err))
  })
  await sendAlerts().catch((err) => {
    console.error('Price alerts:', err)
    errors.push(String(err))
  })
  await refreshRanking().catch((err) => {
    console.error('Tournament decks:', err)
    errors.push(String(err))
  })
  return c.json({ errors }, errors.length > 0 ? 502 : 200)
})

const routes = app
  .get('/', (c) => c.json({ name: 'TCG Collection API' }, 200))
  .route('/v1/auth', auth)
  .route('/v1/catalog', catalogRoutes)
  .route('/v1/lists', listRoutes)
  .route('/v1/me', meRoutes)
  .route('/v1/pictures', pictureRoutes)

export type AppType = typeof routes
export default app
