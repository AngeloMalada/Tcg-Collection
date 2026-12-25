import type { Metadata } from 'next'
import { Settings } from '@/components/settings'
import { gameFrom, read, setting, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage({ params }: PageProps<'/app/[game]/settings'>) {
  const { slug } = await gameFrom(params)
  const { username } = await read((await userApi()).me.$get())
  return (
    <div className="enter">
      <Settings slug={slug} username={username} unique={(await setting('unique')) === 'true'} />
    </div>
  )
}
