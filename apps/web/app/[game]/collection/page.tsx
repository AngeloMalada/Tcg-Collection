import type { Metadata } from 'next'
import { CardBrowser } from '@/components/card-browser'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Collection' }

export default async function CollectionPage({ params }: PageProps<'/[game]/collection'>) {
  const { slug, game, name } = await gameFrom(params)
  const { cards, pending } = await read((await userApi()).me.collection.$get({ query: { game } }))
  const copies = cards.reduce((sum, c) => sum + c.quantity, 0)
  const sets = new Set(cards.map((c) => c.setId)).size
  return (
    <>
      <h1 className="text-2xl font-semibold">{name} collection</h1>
      <p className="label mt-1">
        {cards.length} unique · {copies} total · {sets} sets
      </p>
      {pending > 0 && (
        <p className="mt-3 text-sm text-dim">
          Details of {pending} more cards from your phone are still being downloaded. Reload in a minute to see them.
        </p>
      )}
      <CardBrowser key={slug} cards={cards} owned empty="Nothing here yet. Open a set and add the cards you own." />
    </>
  )
}
