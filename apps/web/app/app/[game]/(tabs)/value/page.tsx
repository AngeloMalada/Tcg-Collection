import type { Metadata } from 'next'
import { PriceAlerts } from '@/components/price-alerts'
import { Portfolio } from '@/components/portfolio'
import { gameFrom, read, userApi } from '@/lib/api'
import { DEFAULT_RANGE, isRange, RANGES } from '@/lib/portfolio'

export const metadata: Metadata = { title: 'Collection value' }

export default async function ValuePage({ params, searchParams }: PageProps<'/app/[game]/value'>) {
  const { slug, game } = await gameFrom(params)
  const { range: wanted } = await searchParams
  const range = isRange(wanted) ? wanted : DEFAULT_RANGE
  const days = RANGES[range].days?.toString()
  const { me } = await userApi()
  const [portfolio, { alerts }] = await Promise.all([read(me.portfolio.$get({ query: { game, days, top: '60' } })), read(me.alerts.$get())])
  return (
    <Portfolio
      slug={slug}
      range={range}
      portfolio={portfolio}
      alerts={<PriceAlerts slug={slug} alerts={alerts.filter((a) => a.game === game)} />}
    />
  )
}
