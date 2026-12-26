import type { Metadata } from 'next'
import { Settings } from '@/components/settings'
import { gameFrom, read, setting, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage({ params }: PageProps<'/app/[game]/settings'>) {
  const { slug } = await gameFrom(params)
  const { me } = await userApi()
  const [{ username }, alerts, profile, unique] = await Promise.all([read(me.$get()), read(me.alerts.$get()), read(me.profile.$get()), setting('unique')])
  return (
    <div className="enter">
      <Settings slug={slug} username={username} unique={unique === 'true'} alerts={alerts} profile={profile} />
    </div>
  )
}
