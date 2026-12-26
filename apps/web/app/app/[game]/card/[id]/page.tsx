import { CardPage } from '@/components/card-page'
import { gameFrom, publicApi, read, userApi } from '@/lib/api'

/** One card by itself, for links to it such as those of notifications. */
export default async function Page({ params }: PageProps<'/app/[game]/card/[id]'>) {
  const { slug, game } = await gameFrom(params)
  const id = decodeURIComponent((await params).id)
  const { card } = await read((await userApi()).me.cards[':id'].$get({ param: { id } }))
  const { prices } = await read(publicApi.catalog.prices.$post({ json: { game, cards: [{ cardId: id, name: card.name, foil: false }] } })).catch(() => ({ prices: [] }))
  return (
    <>
      <title>{`${card.name} · Banishd`}</title>
      <CardPage slug={slug} card={{ ...card, price: prices[0] }} />
    </>
  )
}
