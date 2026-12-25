import type { Metadata } from 'next'
import { DuelBoard } from '@/components/duel'
import { gameFrom, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Duel' }

export default async function DuelPage({ params }: PageProps<'/app/[game]/duel'>) {
  const { slug } = await gameFrom(params)
  await userApi()
  return <DuelBoard key={slug} slug={slug} />
}
