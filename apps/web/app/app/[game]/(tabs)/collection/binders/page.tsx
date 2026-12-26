import type { Metadata } from 'next'
import { Binders } from '@/components/binders'
import { CollectionNav } from '@/components/collection-nav'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Binders' }

export default async function BindersPage({ params }: PageProps<'/app/[game]/collection/binders'>) {
  const { slug, game } = await gameFrom(params)
  const { binders } = await read((await userApi()).me.binders.$get({ query: { game } }))
  return (
    <div className="enter">
      <CollectionNav slug={slug} open="binders" />
      <Binders slug={slug} binders={binders} />
    </div>
  )
}
