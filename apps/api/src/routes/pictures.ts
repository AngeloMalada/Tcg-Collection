import { type Context, Hono } from 'hono'
import { limit } from '../limits.js'
import { largePicture, smallPicture } from '../pictures.js'

/** Card pictures never change, so browsers and Vercel's CDN may keep them for good. */
async function send(c: Context, load: (id: number) => Promise<Buffer | null>) {
  const id = Number.parseInt(c.req.param('file')!, 10)
  const data = id <= 2_147_483_647 ? await load(id) : null
  if (!data) return c.json({ error: 'No such picture.' }, 404, { 'Cache-Control': 'public, max-age=0, s-maxage=86400' })
  return c.body(new Uint8Array(data), 200, {
    'Content-Type': 'image/jpeg',
    'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  })
}

export const pictureRoutes = new Hono()
  // A screen full of cards is a lot of pictures, but the CDN has most of them.
  .use(limit('pictures', 1200))
  .get('/:file{[0-9]+\\.jpg}', (c) => send(c, smallPicture))
  .get('/large/:file{[0-9]+\\.jpg}', (c) => send(c, largePicture))
