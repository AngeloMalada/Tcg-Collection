import Link from 'next/link'
import { CardBrowser } from '@/components/card-browser'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function SetPage({ params }: PageProps<'/[game]/sets/[id]'>) {
  const { slug } = await gameFrom(params)
  const id = decodeURIComponent((await params).id)
  const { set, cards } = await read((await userApi()).me.sets[':id'].$get({ param: { id } }))
  const collected = cards.filter((c) => c.quantity > 0).length
  return (
    <>
      <title>{`${set.name} · TCG Collection`}</title>
      <Link href={`/${slug}/sets`} className="text-sm text-dim hover:text-ink">
        ← All sets
      </Link>
      <h1 className="mt-2 text-2xl font-semibold text-balance">{set.name}</h1>
      <p className="label mt-1">
        {set.code} · {set.releaseDate} · {collected} of {cards.length} collected
      </p>
      <CardBrowser cards={cards} empty="No cards are listed for this set yet." />
    </>
  )
}
