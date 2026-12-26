import type { Metadata } from 'next'
import { Collection } from '@/components/collection'
import { gameFrom, read, setting, userApi } from '@/lib/api'
import { compact } from '@/lib/compact'

export const metadata: Metadata = { title: 'Collection' }

export default async function CollectionPage({ params }: PageProps<'/app/[game]/collection'>) {
  const { slug, game } = await gameFrom(params)
  const collection = await read((await userApi()).me.collection.$get({ query: { game } }))
  return (
    <div className="enter">
      <Collection key={slug} slug={slug} compacted={compact(collection)} unique={(await setting('unique')) === 'true'} />
    </div>
  )
}
