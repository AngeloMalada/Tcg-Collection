import { count, isNull, lt, sql } from 'drizzle-orm'
import { sendAlerts } from './alerts.js'
import { refreshCatalog, reloadOwnedSets } from './catalog.js'
import { db } from './db.js'
import { recordPrices } from './history.js'
import { forgetBatches } from './items.js'
import { forgetLimits } from './limits.js'
import { refreshRanking } from './meta.js'
import { forgetNotifications } from './notifications.js'
import { recordPortfolios } from './portfolio.js'
import { refreshMagicPrices } from './prices.js'
import { jobRuns, lastEdits, lastImports, reports } from './schema.js'

/*
 * What is done once a day, each by a cron of its own in vercel.json, so that one that fails or takes
 * too long does not hold up the others. Those that need new prices run hours after the prices, as
 * Vercel may start a cron any time within its hour.
 */

export const JOBS = {
  /** Includes the prices of Yu-Gi-Oh! cards. */
  catalog: async () => {
    const { errors } = await refreshCatalog()
    await reloadOwnedSets()
    if (errors.length > 0) throw new Error(errors.join('\n'))
  },
  'magic-prices': refreshMagicPrices,
  values: recordPortfolios,
  'price-history': recordPrices,
  alerts: sendAlerts,
  ranking: refreshRanking,
  cleanup: async () => {
    await forgetBatches()
    await forgetLimits()
    await forgetNotifications()
    await db.delete(lastEdits).where(lt(lastEdits.editedAt, sql`now() - interval '30 days'`))
    await db.delete(reports).where(lt(reports.closedAt, sql`now() - interval '30 days'`))
    await db.delete(lastImports).where(lt(lastImports.importedAt, sql`now() - interval '30 days'`))
  },
} satisfies Record<string, () => Promise<unknown>>

export type Job = keyof typeof JOBS
export const isJob = (name: string): name is Job => Object.hasOwn(JOBS, name)

/** Runs a job and remembers how it went. Returns what went wrong, if anything. */
export async function runJob(name: Job): Promise<string | null> {
  const startedAt = new Date()
  // Stays if the server is stopped before the job is done.
  const started = { startedAt, error: 'It did not finish.' }
  await db.insert(jobRuns).values({ name, ...started }).onConflictDoUpdate({ target: jobRuns.name, set: started })
  const error = await JOBS[name]().then(
    () => null,
    (err: unknown) => (console.error(`Job ${name}:`, err), String(err)),
  )
  const done = error ? { error } : { error, succeededAt: new Date() }
  await db.insert(jobRuns).values({ name, startedAt, ...done }).onConflictDoUpdate({ target: jobRuns.name, set: done })
  return error
}

/** A day, and what Vercel may be late. */
const LATE_MS = 30 * 3600_000

/** Whether all is well, for .github/workflows/watch.yml. Says nothing that is not for everyone. */
export async function status() {
  const [runs, [open]] = await Promise.all([db.select().from(jobRuns), db.select({ reports: count() }).from(reports).where(isNull(reports.closedAt))])
  const jobs = Object.keys(JOBS).map((name) => {
    const succeededAt = runs.find((run) => run.name === name)?.succeededAt ?? null
    return { name, succeededAt, ok: succeededAt !== null && Date.now() - succeededAt.getTime() < LATE_MS }
  })
  return { ok: jobs.every((job) => job.ok), jobs, openReports: open!.reports }
}
