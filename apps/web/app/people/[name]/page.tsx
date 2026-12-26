import type { Metadata } from 'next'
import { ListMessage } from '@/components/open-list'
import { ProfileView } from '@/components/profile'
import { WithNav } from '@/components/with-nav'
import { read, setting, visitorApi } from '@/lib/api'
import { DEFAULT_GAME, isGameSlug } from '@/lib/games'

export const metadata: Metadata = {
  description: 'Cards somebody trades and wants, and the decks they built.',
  robots: { index: false },
}

/** The page somebody shares, for whoever has the link. */
export default async function PersonPage({ params }: PageProps<'/people/[name]'>) {
  const name = decodeURIComponent((await params).name)
  const res = await (await visitorApi()).people[':name'].$get({ param: { name } })
  if (res.status === 404) {
    return (
      <WithNav>
        <title>Not found · Banishd</title>
        <ListMessage title="There is no such page">Nobody of that name has a public page.</ListMessage>
      </WithNav>
    )
  }
  const profile = await read(Promise.resolve(res))
  const game = await setting('game')
  return (
    <WithNav>
      <title>{`${profile.username} · Banishd`}</title>
      <ProfileView slug={isGameSlug(game) ? game : DEFAULT_GAME} profile={profile} />
    </WithNav>
  )
}
