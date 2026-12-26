import type { Metadata } from 'next'
import { Collection } from '@/components/collection'
import { CollectionNav } from '@/components/collection-nav'
import { gameFrom, read, setting, userApi } from '@/lib/api'
import { compact } from '@/lib/compact'

export const metadata: Metadata = { title: 'Collection' }

export default async function CollectionPage({ params, searchParams }: PageProps<'/app/[game]/collection'>) {
  const { slug, game } = await gameFrom(params)
  const { binder } = await searchParams
  const { me } = await userApi()
  const [collection, { copies }, { binders }] = await Promise.all([
    read(me.collection.$get({ query: { game } })),
    read(me.copies.$get()),
    read(me.binders.$get({ query: { game } })),
  ])
  const into = binders.find((b) => b.id === binder)
  return (
    <div className="enter">
      <CollectionNav slug={slug} open="cards" />
      <Collection
        key={`${slug} ${into?.id}`}
        slug={slug}
        compacted={compact(collection)}
        unique={(await setting('unique')) === 'true'}
        copies={copies}
        binders={binders.map(({ id, name }) => ({ id, name }))}
        into={into && { id: into.id, name: into.name }}
      />
    </div>
  )
}
