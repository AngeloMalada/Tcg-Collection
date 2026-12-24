import type { Metadata } from 'next'
import { OldSharedList } from '@/components/old-shared-list'
import { WithNav } from '@/components/with-nav'
import { setting } from '@/lib/api'
import { DEFAULT_GAME, isGameSlug } from '@/lib/games'

export const metadata: Metadata = {
  title: 'Shared list',
  description: 'Magic: The Gathering and Yu-Gi-Oh! cards someone wants or trades.',
  robots: { index: false },
}

/** Opens links of the form /list#r=…, as sent by app versions up to 1.3.1. Only the browser can read them. */
export default async function OldSharedListPage() {
  const game = await setting('game')
  return (
    <WithNav>
      <OldSharedList lastGame={isGameSlug(game) ? game : DEFAULT_GAME} />
    </WithNav>
  )
}
