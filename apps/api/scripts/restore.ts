import { createReadStream } from 'node:fs'
import { restore } from '../src/backup.js'
import { db } from '../src/db.js'

/*
 * Puts a backup (see src/backup.ts) into an empty database:
 *
 *   npm run db:migrate -w apps/api
 *   npm run db:restore -w apps/api -- 2026-12-26.jsonl.gz
 */

const [file] = process.argv.slice(2)
if (!file) throw new Error('Name the file to restore.')
await restore(createReadStream(file))
await db.$client.end()
console.log('Restored.')
