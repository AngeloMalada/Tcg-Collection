import type { Metadata } from 'next'
import { Scanner } from '@/components/scanner'
import { gameFrom, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Scan' }

export default async function ScanPage({ params }: PageProps<'/app/[game]/scan'>) {
  const { slug } = await gameFrom(params)
  await userApi()
  return (
    <div className="enter">
      <Scanner key={slug} slug={slug} />
    </div>
  )
}
