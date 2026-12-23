import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'

// Vercel runs this as the build step. Only production builds may change the production schema.
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
  console.log('Preview build: skipping migrations')
} else {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const db = drizzle(url)
  await migrate(db, { migrationsFolder: './migrations' })
  await db.$client.end()
  console.log('Migrations applied')
}
