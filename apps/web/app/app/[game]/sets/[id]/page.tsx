import { SetCards } from '@/components/set-cards'
import { gameFrom, publicApi, read, setting, userApi } from '@/lib/api'

export default async function SetPage({ params }: PageProps<'/app/[game]/sets/[id]'>) {
  const { slug } = await gameFrom(params)
  const id = decodeURIComponent((await params).id)
  const { set, cards } = await read((await userApi()).me.sets[':id'].$get({ param: { id } }))
  // Not waited for: the cards show up first, and their prices follow.
  const prices = read(publicApi.catalog.sets[':id'].prices.$get({ param: { id } }, { init: { next: { revalidate: 600 } } })).then(
    (r) => r.prices,
    () => ({}),
  )
  return (
    <>
      <title>{`${set.name} · TCG Collection`}</title>
      <SetCards
        set={set}
        cards={cards}
        prices={prices}
        unique={(await setting('unique')) === 'true'}
        back={`/app/${slug}/sets`}
      />
    </>
  )
}
