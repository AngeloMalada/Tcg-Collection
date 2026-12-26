import type { Metadata } from 'next'
import { CollectionNav } from '@/components/collection-nav'
import { SetProgress } from '@/components/set-progress'
import { gameFrom, read, setting, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Set completion' }

export default async function SetProgressPage({ params }: PageProps<'/app/[game]/collection/sets'>) {
  const { slug, game } = await gameFrom(params)
  const unique = (await setting('unique')) === 'true'
  const { sets } = await read((await userApi()).me.sets.$get({ query: { game, unique: unique ? 'true' : undefined } }))
  return (
    <div className="enter">
      <CollectionNav slug={slug} open="sets" />
      <SetProgress slug={slug} sets={sets.filter((s) => s.collected > 0)} unique={unique} />
    </div>
  )
}
