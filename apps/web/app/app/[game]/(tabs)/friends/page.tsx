import type { Metadata } from 'next'
import { Friends, ListsOrFriends } from '@/components/friends'
import { gameFrom, read, userApi } from '@/lib/api'
import { newsOf } from '@/lib/chat'

export const metadata: Metadata = { title: 'Friends' }

export default async function FriendsPage({ params }: PageProps<'/app/[game]/friends'>) {
  const { slug } = await gameFrom(params)
  const friends = await read((await userApi()).me.friends.$get())
  return (
    <div className="enter">
      <ListsOrFriends slug={slug} open="friends" news={newsOf(friends)} />
      <Friends slug={slug} {...friends} />
    </div>
  )
}
