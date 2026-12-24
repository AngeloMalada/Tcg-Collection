import type { Metadata } from 'next'
import { Catalog } from '@/components/catalog'
import { gameFrom, read, setting, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Catalog' }

export default async function CatalogPage({ params }: PageProps<'/app/[game]/sets'>) {
  const { slug, game } = await gameFrom(params)
  const unique = (await setting('unique')) === 'true' ? 'true' : undefined
  const { me } = await userApi()
  const [{ sets }, { precons }] = await Promise.all([
    read(me.sets.$get({ query: { game, unique } })),
    read(me.precons.$get({ query: { game } })),
  ])
  // Thousands of descriptions would double the size of the page.
  const listed = precons.map(({ description: _, deckFileName: __, ...precon }) => precon)
  return (
    <div className="enter">
      <Catalog key={slug} slug={slug} sets={sets} precons={listed} />
    </div>
  )
}
