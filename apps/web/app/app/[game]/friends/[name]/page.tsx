import { FriendView } from '@/components/friend'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function FriendPage({ params }: PageProps<'/app/[game]/friends/[name]'>) {
  const { slug, game } = await gameFrom(params)
  const name = decodeURIComponent((await params).name)
  const friend = (await userApi()).me.friends[':name']
  const [lists, trade] = await Promise.all([
    read(friend.$get({ param: { name } })),
    read(friend.trade.$get({ param: { name }, query: { game } })),
  ])
  return (
    <>
      <title>{`${lists.username} · TCG Collection`}</title>
      <FriendView slug={slug} friend={lists} trade={trade} />
    </>
  )
}
