import { eq } from 'drizzle-orm'
import { db } from './db.js'
import { pictures } from './schema.js'

/*
 * YGOPRODeck asks everybody to keep their own copies of its card pictures instead of linking to them.
 * We fetch a picture when someone first needs it. The small ones, up to 30 KB, then stay in the
 * database; the large ones, five times that and only for scanned foreign cards, in Vercel's CDN.
 */

const SOURCE = 'https://images.ygoprodeck.com/images'
const PICTURES = 'https://tcg-collection-api.vercel.app/v1/pictures'
const MAX_BYTES = 2_000_000

/** Our copy of a picture at YGOPRODeck; any other address as it is. */
export const ownPicture = (url: string | null) =>
  url?.replace(/^https:\/\/images\.ygoprodeck\.com\/images\/cards(_small)?\/(\d+)\.jpg$/, (_, small, id) => `${PICTURES}/${small ? '' : 'large/'}${id}.jpg`) ?? null

/** Null when YGOPRODeck has no such picture. */
async function download(folder: 'cards' | 'cards_small', id: number): Promise<Buffer | null> {
  const res = await fetch(`${SOURCE}/${folder}/${id}.jpg`, { signal: AbortSignal.timeout(15_000) })
  if (res.status === 404) return null
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/jpeg')) throw new Error(`Picture ${id}: HTTP ${res.status}`)
  const data = Buffer.from(await res.arrayBuffer())
  if (data.length === 0 || data.length > MAX_BYTES) throw new Error(`Picture ${id}: ${data.length} bytes`)
  return data
}

export const largePicture = (id: number) => download('cards', id)

export async function smallPicture(id: number): Promise<Buffer | null> {
  const [kept] = await db.select({ data: pictures.data }).from(pictures).where(eq(pictures.id, id))
  if (kept) return kept.data
  const data = await download('cards_small', id)
  if (data) await db.insert(pictures).values({ id, data }).onConflictDoNothing()
  return data
}
