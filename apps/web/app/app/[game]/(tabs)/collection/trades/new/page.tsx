import type { Metadata } from 'next'
import { TradeForm } from '@/components/trade-form'
import { gameFrom } from '@/lib/api'

export const metadata: Metadata = { title: 'Record a trade or sale' }

export default async function NewTradePage({ params }: PageProps<'/app/[game]/collection/trades/new'>) {
  const { slug } = await gameFrom(params)
  return (
    <div className="enter">
      <TradeForm slug={slug} />
    </div>
  )
}
