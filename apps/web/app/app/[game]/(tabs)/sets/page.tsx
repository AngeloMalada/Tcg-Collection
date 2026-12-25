import type { Metadata } from 'next'
import { Catalog } from '@/components/catalog'
import { gameFrom, publicApi, read, setting, userApi } from '@/lib/api'

export const metadata: Metadata = { title: 'Catalog' }

export default async function CatalogPage({ params }: PageProps<'/app/[game]/sets'>) {
  const { slug, game } = await gameFrom(params)
  const unique = (await setting('unique')) === 'true' ? 'true' : undefined
  const { me } = await userApi()
  const [{ sets }, { precons }, ranking, formats] = await Promise.all([
    read(me.sets.$get({ query: { game, unique } })),
    read(me.precons.$get({ query: { game } })),
    // The rest of the catalog does not depend on it.
    game === 'YUGIOH' ? read(publicApi.catalog.meta.$get({ query: {} })).catch(() => undefined) : undefined,
    game === 'MTG' ? read(publicApi.catalog.meta.formats.$get()).then((r) => r.formats, () => []) : [],
  ])
  // Thousands of descriptions would double the size of the page.
  const listed = precons.map(({ description: _, deckFileName: __, ...precon }) => precon)
  return (
    <div className="enter">
      <Catalog key={slug} slug={slug} sets={sets} precons={listed} ranking={ranking} formats={formats} />
    </div>
  )
}
