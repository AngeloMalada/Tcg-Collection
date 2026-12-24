import { SetCards } from '@/components/set-cards'
import { gameFrom, read, setting, userApi } from '@/lib/api'

export default async function SetPage({ params }: PageProps<'/app/[game]/sets/[id]'>) {
  const { slug } = await gameFrom(params)
  const id = decodeURIComponent((await params).id)
  const { set, cards } = await read((await userApi()).me.sets[':id'].$get({ param: { id } }))
  return (
    <>
      <title>{`${set.name} · TCG Collection`}</title>
      <SetCards set={set} cards={cards} unique={(await setting('unique')) === 'true'} back={`/app/${slug}/sets`} />
    </>
  )
}
