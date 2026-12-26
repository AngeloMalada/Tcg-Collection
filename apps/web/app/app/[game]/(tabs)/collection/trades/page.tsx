import type { Metadata } from 'next'
import { CollectionNav } from '@/components/collection-nav'
import { Trades } from '@/components/trades'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Trades and sales' }

export default async function TradesPage({ params }: PageProps<'/app/[game]/collection/trades'>) {
  const { slug, game } = await gameFrom(params)
  const trades = await read((await userApi()).me.trades.$get({ query: { game } }))
  return (
    <div className="enter">
      <CollectionNav slug={slug} open="trades" />
      <Trades slug={slug} {...trades} />
    </div>
  )
}
