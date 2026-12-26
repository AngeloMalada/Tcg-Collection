import { Readable } from 'node:stream'
import { createGunzip, createGzip } from 'node:zlib'
import { createInterface } from 'node:readline'
import { del, list, put } from '@vercel/blob'
import { sql } from 'drizzle-orm'
import { db } from './db.js'
import { dayOf } from './portfolio.js'

/*
 * A copy of everything people entrusted to us, kept outside the database: Neon can only go back a few
 * hours. The card catalog is left out, since it can be downloaded again. scripts/restore.ts puts a copy
 * into an empty database.
 */

const KEPT_DAYS = 14
const FOLDER = 'backups/'

/** Those that others refer to come first. */
export const TABLES = [
  'users', 'user_items', 'list_shares', 'list_follows', 'friendships', 'messages', 'chat_reads', 'blocks', 'reports',
  'portfolio_days', 'purchases', 'card_prices', 'price_watches', 'price_alerts', 'push_subscriptions', 'server_keys',
] as const
const ROWS_AT_ONCE = 500

/** Every row on a line of its own: [table, row]. All as of the same moment. */
async function* lines() {
  // A transaction with a generator inside: pages of rows go out while it is open.
  const client = await db.$client.connect()
  try {
    await client.query('begin isolation level repeatable read read only')
    for (const table of TABLES) {
      await client.query(`declare backup cursor for select row_to_json(t)::text as row from "${table}" t`)
      while (true) {
        const { rows } = await client.query<{ row: string }>(`fetch ${ROWS_AT_ONCE} from backup`)
        for (const { row } of rows) yield `["${table}",${row}]\n`
        if (rows.length < ROWS_AT_ONCE) break
      }
      await client.query('close backup')
    }
  } finally {
    await client.query('rollback').catch(() => {})
    client.release()
  }
}

export const dump = async () => Buffer.concat(await Readable.from(lines()).pipe(createGzip()).toArray())

/** Stores a copy for today, and deletes those that are too old. */
export async function backUp() {
  // Vercel adds this when a Blob store is connected to the project.
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error('No Blob store is connected to keep backups in')
  await put(`${FOLDER}${dayOf(Date.now())}.jsonl.gz`, await dump(), {
    access: 'private',
    contentType: 'application/gzip',
    allowOverwrite: true,
  })
  const { blobs } = await list({ prefix: FOLDER, limit: 1000 })
  const old = blobs.filter((b) => b.uploadedAt.getTime() < Date.now() - KEPT_DAYS * 24 * 3600_000)
  if (old.length > 0) await del(old.map((b) => b.url))
}

/** Puts what [dump] made into a database that has nobody in it yet. */
export async function restore(file: Readable) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.execute(sql`select 1 from users limit 1`)
    if (rows.length > 0) throw new Error('This database already has users. Restore into an empty one.')
    const put = async (table: string, page: unknown[]) => {
      if (!(TABLES as readonly string[]).includes(table)) throw new Error(`Unknown table ${table}`)
      const name = sql.identifier(table)
      await tx.execute(sql`insert into ${name} overriding system value
        select * from json_populate_recordset(null::${name}, ${JSON.stringify(page)}::json) on conflict do nothing`)
    }
    let table = ''
    let page: unknown[] = []
    for await (const line of createInterface({ input: file.pipe(createGunzip()) })) {
      const [of, row] = JSON.parse(line) as [string, unknown]
      if (page.length > 0 && (of !== table || page.length === ROWS_AT_ONCE)) {
        await put(table, page)
        page = []
      }
      table = of
      page.push(row)
    }
    if (page.length > 0) await put(table, page)
    // New rows are numbered after the restored ones.
    for (const numbered of ['messages', 'reports', 'price_alerts', 'purchases']) {
      await tx.execute(sql`select setval(pg_get_serial_sequence(${numbered}, 'id'), coalesce(max(id), 0) + 1, false) from ${sql.identifier(numbered)}`)
    }
  })
}
