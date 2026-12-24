import type { Metadata } from 'next'
import { Settings } from '@/components/settings'
import { read, setting, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const { username } = await read((await userApi()).me.$get())
  return (
    <div className="enter">
      <Settings username={username} unique={(await setting('unique')) === 'true'} />
    </div>
  )
}
