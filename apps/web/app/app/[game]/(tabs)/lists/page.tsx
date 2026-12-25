import type { Metadata } from 'next'
import { ListsOrFriends } from '@/components/friends'
import { Lists } from '@/components/lists'
import { gameFrom, read, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Lists' }

export default async function ListsPage({ params }: PageProps<'/app/[game]/lists'>) {
  const { slug, game } = await gameFrom(params)
  const { me } = await userApi()
  const [lists, friends] = await Promise.all([read(me.lists.$get({ query: { game } })), read(me.friends.$get())])
  return (
    <div className="enter">
      <ListsOrFriends slug={slug} open="lists" requests={friends.received.length} />
      <Lists slug={slug} {...lists} />
    </div>
  )
}
