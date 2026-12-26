import type { Metadata } from 'next'
import { DeckView } from '@/components/deck-view'
import { ListMessage } from '@/components/open-list'
import { WithNav } from '@/components/with-nav'
import { read, visitorApi } from '@/lib/api'
import { slugOf } from '@/lib/games'

export const metadata: Metadata = {
  description: 'A Magic: The Gathering or Yu-Gi-Oh! deck somebody built.',
  robots: { index: false },
}

/** One deck, for its owner and, if it is public, for whoever has the link. */
export default async function DeckPage({ params }: PageProps<'/decks/[id]'>) {
  const { id } = await params
  const res = await (await visitorApi()).people.decks[':id'].$get({ param: { id } })
  if (res.status === 404) {
    return (
      <WithNav>
        <title>Deck · Banishd</title>
        <ListMessage title="This deck cannot be shown" signIn={`/app/login?next=/decks/${id}`}>
          It is private, or does not exist any more. If it is yours, sign in to open it.
        </ListMessage>
      </WithNav>
    )
  }
  const { signedIn, ...deck } = await read(Promise.resolve(res))
  const slug = slugOf(deck.game)
  return (
    <WithNav slug={slug}>
      <title>{`${deck.name} · Banishd`}</title>
      <DeckView slug={slug} deck={deck} signedIn={signedIn} />
    </WithNav>
  )
}
