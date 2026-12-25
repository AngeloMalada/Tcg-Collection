import type { Metadata } from 'next'
import { Portfolio } from '@/components/portfolio'
import { gameFrom, read, userApi } from '@/lib/api'
import { DEFAULT_RANGE, isRange, RANGES } from '@/lib/portfolio'

export const metadata: Metadata = { title: 'Collection value' }

export default async function ValuePage({ params, searchParams }: PageProps<'/app/[game]/value'>) {
  const { slug, game } = await gameFrom(params)
  const { range: wanted } = await searchParams
  const range = isRange(wanted) ? wanted : DEFAULT_RANGE
  const days = RANGES[range].days?.toString()
  const portfolio = await read((await userApi()).me.portfolio.$get({ query: { game, days } }))
  return <Portfolio slug={slug} range={range} portfolio={portfolio} />
}
