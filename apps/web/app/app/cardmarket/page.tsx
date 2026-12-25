import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Icon } from '@/components/icons'
import { ListMessage } from '@/components/open-list'
import { Price } from '@/components/price'
import { publicApi, read } from '@/lib/api'

export const metadata: Metadata = { title: 'Cardmarket · TCG Collection', robots: { index: false } }

/** Leads to a card's page on Cardmarket, by way of a question when its set has several versions of it. */
export default async function CardmarketPage({ searchParams }: PageProps<'/app/cardmarket'>) {
  const { card, exact } = await searchParams
  const res = await publicApi.catalog.cardmarket.$get({ query: { cardId: String(card ?? ''), exact: exact === '1' ? '1' : undefined } })
  if (res.status !== 200) {
    return <ListMessage title="This card could not be found">Please try again from the card itself.</ListMessage>
  }
  const { name, versions, searchUrl } = await read(Promise.resolve(res))
  if (versions.length < 2) redirect(versions[0]?.url ?? searchUrl)
  return (
    <main className="enter mx-auto max-w-md px-4 py-8">
      <h1 className="text-xl font-semibold">Which version do you have?</h1>
      <p className="mt-1 text-sm text-dim">
        Cardmarket sells {versions.length} versions of {name} from this set.
      </p>
      <ul className="mt-5 grid grid-cols-1 gap-2">
        {versions.map(({ url, setName, number, rarity, price }) => (
          <li key={url}>
            <a href={url} className="panel flex items-center gap-3 px-4 py-3 transition-colors hover:border-muted">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{rarity ?? (number ? `Version ${number}` : name)}</span>
                <span className="block truncate text-xs text-muted">
                  {[number && `V.${number}`, setName].filter(Boolean).join(' · ')}
                </span>
              </span>
              <Price price={price === null ? null : { amount: price, from: false }} className="text-sm" />
              <Icon name="open" className="size-4 text-dim" />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">Prices are Cardmarket’s trend prices, updated daily.</p>
      <a href={searchUrl} className="mt-4 inline-block text-sm text-dim underline underline-offset-4">
        Not listed? Search Cardmarket
      </a>
    </main>
  )
}
