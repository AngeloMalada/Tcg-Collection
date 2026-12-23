import type { Metadata } from 'next'
import { SetBrowser } from '@/components/set-browser'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Sets' }

export default async function SetsPage({ params }: PageProps<'/[game]/sets'>) {
  const { slug, game } = await gameFrom(params)
  const { sets } = await read((await userApi()).me.sets.$get({ query: { game } }))
  return <SetBrowser key={slug} slug={slug} sets={sets} />
}
