import type { Metadata } from 'next'
import { ScanToAdd } from '@/components/scan-to-add'
import { gameFrom, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Scan to add' }

export default async function ScanToAddPage({ params }: PageProps<'/app/[game]/sets/scan'>) {
  const { slug } = await gameFrom(params)
  await userApi()
  return <ScanToAdd key={slug} slug={slug} />
}
