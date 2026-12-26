import { notFound } from 'next/navigation'
import { ArchetypeDecks } from '@/components/meta'
import { archetypeOf } from '@/lib/games'
import { filtersFrom } from '@/lib/meta-filters'
import { gameFrom, publicApi, read } from '@/lib/api'

export default async function ArchetypePage({ params, searchParams }: PageProps<'/app/[game]/meta/[archetype]'>) {
  const { slug } = await gameFrom(params)
  const archetype = decodeURIComponent((await params).archetype)
  if (archetypeOf(archetype).slug !== slug) notFound()
  const { banlists } = await read(publicApi.catalog.meta.banlists.$get())
  return (
    <>
      <title>{`${archetypeOf(archetype).name} decks · Banishd`}</title>
      <ArchetypeDecks archetype={archetype} filters={filtersFrom(await searchParams, banlists)} banlists={banlists} />
    </>
  )
}
