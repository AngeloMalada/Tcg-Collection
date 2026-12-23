import Link from 'next/link'
import { notFound } from 'next/navigation'
import { CardBrowser } from '@/components/card-browser'
import { OwnedDeckStepper } from '@/components/deck-browser'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function DeckPage({ params }: PageProps<'/[game]/decks/[id]'>) {
  const { slug, game } = await gameFrom(params)
  const id = decodeURIComponent((await params).id)
  const api = await userApi()
  const [{ precons }, { cards }] = await Promise.all([
    read(api.me.precons.$get({ query: { game } })),
    read(api.me.precons[':id'].cards.$get({ param: { id } })),
  ])
  const deck = precons.find((p) => p.id === id)
  if (!deck) notFound()
  return (
    <>
      <title>{`${deck.name} · TCG Collection`}</title>
      <Link href={`/${slug}/decks`} className="text-sm text-dim hover:text-ink">
        ← All decks
      </Link>
      <h1 className="mt-2 text-2xl font-semibold text-balance">{deck.name}</h1>
      <p className="label mt-1">
        {deck.category} · {deck.setCode} · {deck.releaseYear} · {cards.reduce((n, c) => n + c.inDeck, 0)} cards
      </p>
      {cards.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <OwnedDeckStepper deck={deck} />
          <p className="text-sm text-dim">Adding a deck adds all its cards to your collection.</p>
        </div>
      )}
      <CardBrowser cards={cards} empty="No card list is available for this deck yet." />
    </>
  )
}
