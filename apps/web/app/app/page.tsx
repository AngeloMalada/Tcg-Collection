import { redirect } from 'next/navigation'
import { setting } from '@/lib/api'
import { DEFAULT_GAME, isGameSlug } from '@/lib/games'

/** Opens the catalog of the game that was open last. */
export default async function AppPage() {
  const game = await setting('game')
  redirect(`/app/${isGameSlug(game) ? game : DEFAULT_GAME}/sets`)
}
