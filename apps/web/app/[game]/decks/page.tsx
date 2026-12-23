import type { Metadata } from 'next'
import { DeckBrowser } from '@/components/deck-browser'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Decks' }

export default async function DecksPage({ params }: PageProps<'/[game]/decks'>) {
  const { slug, game } = await gameFrom(params)
  const { precons } = await read((await userApi()).me.precons.$get({ query: { game } }))
  return <DeckBrowser key={slug} slug={slug} decks={precons} />
}
