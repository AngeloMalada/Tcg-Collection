import { timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { auth } from './auth.js'
import { isJob, runJob, status } from './jobs.js'
import { catalogRoutes } from './routes/catalog.js'
import { listRoutes } from './routes/lists.js'
import { meRoutes } from './routes/me.js'
import { peopleRoutes } from './routes/people.js'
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
app.get('/cron/:job', async (c) => {
  const expected = Buffer.from(`Bearer ${process.env.CRON_SECRET}`)
  const given = Buffer.from(c.req.header('Authorization') ?? '')
  if (!process.env.CRON_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return c.json({ error: 'Unauthorized.' }, 401)
  }
  const job = c.req.param('job')
  if (!isJob(job)) return c.json({ error: 'No such job.' }, 404)
  const error = await runJob(job)
  return error ? c.json({ error }, 502) : c.json({ ok: true }, 200)
})

const routes = app
  .get('/', (c) => c.json({ name: 'Banishd API' }, 200))
  .get('/v1/status', async (c) => c.json(await status(), 200))
  .route('/v1/auth', auth)
  .route('/v1/catalog', catalogRoutes)
  .route('/v1/lists', listRoutes)
  .route('/v1/me', meRoutes)
  .route('/v1/people', peopleRoutes)
  .route('/v1/pictures', pictureRoutes)

export type AppType = typeof routes
export default app
