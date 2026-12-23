import type { Metadata } from 'next'
import { Lists } from '@/components/lists'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Want and trade lists' }

export default async function ListsPage({ params }: PageProps<'/[game]/lists'>) {
  const { slug, game } = await gameFrom(params)
  const { entries } = await read((await userApi()).me.lists.$get({ query: { game } }))
  return <Lists key={slug} slug={slug} entries={entries} />
}
