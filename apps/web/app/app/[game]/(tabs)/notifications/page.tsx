import type { Metadata } from 'next'
import { Notifications } from '@/components/notifications'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Notifications' }

export default async function NotificationsPage({ params }: PageProps<'/app/[game]/notifications'>) {
  const { slug } = await gameFrom(params)
  const { notifications } = await read((await userApi()).me.notifications.$get())
  return (
    <div className="enter">
      <Notifications slug={slug} notifications={notifications} />
    </div>
  )
}
