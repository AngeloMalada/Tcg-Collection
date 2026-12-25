import { notFound } from 'next/navigation'
import { MetaDeckView } from '@/components/meta'
import { archetypeOf } from '@/lib/games'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function MetaDeckPage({ params }: PageProps<'/app/[game]/meta/[archetype]/[deck]'>) {
  const { slug } = await gameFrom(params)
  const { archetype: encoded, deck } = await params
  const archetype = decodeURIComponent(encoded)
  const id = decodeURIComponent(deck)
  if (archetypeOf(archetype).slug !== slug) notFound()
  const found = await read((await userApi()).me.decks[':id'].$get({ param: { id } }))
  return (
    <>
      <title>{`${found.name} · TCG Collection`}</title>
      <MetaDeckView archetype={archetype} deck={found} />
    </>
  )
}
