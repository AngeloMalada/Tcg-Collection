import type { Metadata } from 'next'
import { FriendsList } from '@/components/friends-list'
import { setting } from '@/lib/api'
import { DEFAULT_GAME, isGameSlug } from '@/lib/games'

export const metadata: Metadata = {
  title: 'Friend’s list',
  description: 'Magic: The Gathering and Yu-Gi-Oh! cards someone wants or trades.',
  robots: { index: false },
}

/** Opens links of the form /list#r=… for anyone; the list itself is only readable in the browser. */
export default async function FriendsListPage() {
  const game = await setting('game')
  return <FriendsList lastGame={isGameSlug(game) ? game : DEFAULT_GAME} />
}
