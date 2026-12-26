import type { Metadata } from 'next'
import { Decks } from '@/components/decks'
import { gameFrom, publicApi, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Decks' }

export default async function DecksPage({ params }: PageProps<'/app/[game]/decks'>) {
  const { slug, game } = await gameFrom(params)
  const { me } = await userApi()
  const [decks, ranking, metaFormats, banlists] = await Promise.all([
    read(me['built-decks'].$get({ query: { game } })),
    // The rest of the screen does not depend on it.
    game === 'YUGIOH' ? read(publicApi.catalog.meta.$get({ query: {} })).catch(() => undefined) : undefined,
    game === 'MTG' ? read(publicApi.catalog.meta.formats.$get()).then((r) => r.formats, () => []) : [],
    game === 'YUGIOH' ? read(publicApi.catalog.meta.banlists.$get()).then((r) => r.banlists, () => []) : [],
  ])
  return (
    <div className="enter">
      <Decks key={slug} slug={slug} {...decks} ranking={ranking} metaFormats={metaFormats} banlists={banlists} />
    </div>
  )
}
