import Link from 'next/link'
import type { GameSlug } from '@/lib/games'

const SECTIONS = {
  cards: ['Cards', 'collection'],
  sets: ['Sets', 'collection/sets'],
  binders: ['Binders', 'collection/binders'],
  trades: ['Trades', 'collection/trades'],
  value: ['Value', 'value'],
} as const

/** Switches between the parts of the Collection tab. */
export function CollectionNav({ slug, open }: { slug: GameSlug; open: keyof typeof SECTIONS }) {
  return (
    <nav aria-label="Collection" data-tour="collection" className="mb-4 flex gap-1 rounded-lg border border-border bg-surface p-1">
      {Object.entries(SECTIONS).map(([key, [name, path]]) => (
        <Link
          key={key}
          href={`/app/${slug}/${path}`}
          data-tour={`collection-${key}`}
          aria-current={key === open ? 'page' : undefined}
          className="press flex h-9 flex-1 items-center justify-center rounded-md text-sm text-dim aria-[current]:bg-primary aria-[current]:font-semibold aria-[current]:text-on-primary"
        >
          {name}
        </Link>
      ))}
    </nav>
  )
}
