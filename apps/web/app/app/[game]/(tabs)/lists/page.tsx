import type { Metadata } from 'next'
import { Lists } from '@/components/lists'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Lists' }

export default async function ListsPage({ params }: PageProps<'/app/[game]/lists'>) {
  const { slug, game } = await gameFrom(params)
  const lists = await read((await userApi()).me.lists.$get({ query: { game } }))
  return <Lists slug={slug} {...lists} />
}
