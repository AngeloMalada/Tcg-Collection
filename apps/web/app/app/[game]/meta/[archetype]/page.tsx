import { notFound } from 'next/navigation'
import { ArchetypeDecks } from '@/components/meta'
import { gameFrom, publicApi, read } from '@/lib/api'

export default async function ArchetypePage({ params }: PageProps<'/app/[game]/meta/[archetype]'>) {
  if ((await gameFrom(params)).game !== 'YUGIOH') notFound()
  const archetype = decodeURIComponent((await params).archetype)
  const { decks } = await read(publicApi.catalog.meta.decks.$get({ query: { archetype } }))
  return (
    <>
      <title>{`${archetype} decks · TCG Collection`}</title>
      <ArchetypeDecks archetype={archetype} decks={decks} />
    </>
  )
}
