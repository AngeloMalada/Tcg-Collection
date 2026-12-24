import { notFound } from 'next/navigation'
import { MetaDeckView } from '@/components/meta'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function MetaDeckPage({ params }: PageProps<'/app/[game]/meta/[archetype]/[deck]'>) {
  if ((await gameFrom(params)).game !== 'YUGIOH') notFound()
  const { archetype, deck: id } = await params
  const deck = await read((await userApi()).me.decks[':id'].$get({ param: { id } }))
  return (
    <>
      <title>{`${deck.name} · TCG Collection`}</title>
      <MetaDeckView archetype={decodeURIComponent(archetype)} deck={deck} />
    </>
  )
}
