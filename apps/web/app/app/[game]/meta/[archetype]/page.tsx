import { notFound } from 'next/navigation'
import { ArchetypeDecks } from '@/components/meta'
import { archetypeOf } from '@/lib/games'
import { gameFrom, publicApi, read } from '@/lib/api'

export default async function ArchetypePage({ params }: PageProps<'/app/[game]/meta/[archetype]'>) {
  const { slug } = await gameFrom(params)
  const archetype = decodeURIComponent((await params).archetype)
  if (archetypeOf(archetype).slug !== slug) notFound()
  const { decks } = await read(publicApi.catalog.meta.decks.$get({ query: { archetype } }))
  return (
    <>
      <title>{`${archetypeOf(archetype).name} decks · TCG Collection`}</title>
      <ArchetypeDecks archetype={archetype} decks={decks} />
    </>
  )
}
