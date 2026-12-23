import type { Metadata } from 'next'
import { FriendsList } from '@/components/friends-list'
import { setting, userApi } from '@/lib/api'
import { DEFAULT_GAME, isGameSlug } from '@/lib/games'

export const metadata: Metadata = { title: 'Friend’s list' }

/** Opens links of the form /list#r=…; the list itself is only readable in the browser. */
export default async function FriendsListPage() {
  await userApi() // signs in first when needed
  const game = await setting('game')
  return <FriendsList lastGame={isGameSlug(game) ? game : DEFAULT_GAME} />
}
