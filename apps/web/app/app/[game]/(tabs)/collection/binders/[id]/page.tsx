import { notFound } from 'next/navigation'
import { BinderView } from '@/components/binders'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function BinderPage({ params }: PageProps<'/app/[game]/collection/binders/[id]'>) {
  const { slug, game } = await gameFrom(params)
  const { id } = await params
  const { me } = await userApi()
  const [{ binders }, { copies }, collection] = await Promise.all([
    read(me.binders.$get({ query: { game } })),
    read(me.copies.$get()),
    read(me.collection.$get({ query: { game } })),
  ])
  const binder = binders.find((b) => b.id === id)
  if (!binder) notFound()
  const cards = collection.cards.flatMap((card) => {
    const inside = (copies[card.id] ?? []).filter((g) => g.binderId === id)
    return inside.length > 0 ? [{ card, inside }] : []
  })
  return (
    <>
      <title>{`${binder.name} · Banishd`}</title>
      <BinderView slug={slug} binder={binder} cards={cards} />
    </>
  )
}
