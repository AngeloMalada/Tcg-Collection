import { redirect } from 'next/navigation'
import { setting } from '@/lib/api'
import { DEFAULT_GAME, isGameSlug } from '@/lib/games'

export default async function Home() {
  const game = await setting('game')
  redirect(`/${isGameSlug(game) ? game : DEFAULT_GAME}/sets`)
}
