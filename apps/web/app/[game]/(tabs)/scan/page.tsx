import type { Metadata } from 'next'
import { Scanner } from '@/components/scanner'
import { gameFrom, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Scan' }

export default async function ScanPage({ params }: PageProps<'/[game]/scan'>) {
  const { slug } = await gameFrom(params)
  await userApi() // scanned cards go to someone's collection
  return <Scanner key={slug} slug={slug} />
}
