'use client'

import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import { visitUrl } from '@/lib/visit-url'

const withoutNames = <E extends { url: string }>(event: E): E => ({ ...event, url: visitUrl(event.url) })

/** Counts visits and measures how fast pages are, through Vercel and without cookies. The privacy policy describes it. */
export function Visits() {
  return (
    <>
      <Analytics beforeSend={withoutNames} />
      <SpeedInsights beforeSend={withoutNames} />
    </>
  )
}
