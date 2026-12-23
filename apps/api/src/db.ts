import { attachDatabasePool } from '@vercel/functions'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 5_000 })
attachDatabasePool(pool)

export const db = drizzle(pool)
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
