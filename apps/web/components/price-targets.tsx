'use client'

import Link from 'next/link'
import { useTransition } from 'react'
import { removeTarget } from '@/lib/actions'
import type { GameSlug } from '@/lib/games'
import type { PriceTarget } from '@/lib/types'
import { targetAsText } from './card-targets'
import { CardImage } from './card-sheet'
import { GameBadge } from './controls'
import { Icon } from './icons'
import { euros } from './price'
import { save } from './use-change'

export const cardHref = (slug: GameSlug, id: string) => `/app/${slug}/card/${encodeURIComponent(id)}`

/** The prices the user waits for, those reached first. */
export function PriceTargets({ slug, targets }: { slug: GameSlug; targets: PriceTarget[] }) {
  const [busy, startSaving] = useTransition()
  if (targets.length === 0) return null
  const sorted = targets.toSorted((a, b) => Number(b.reachedPrice !== null) - Number(a.reachedPrice !== null))
  return (
    <section className="mt-5">
      <h2 className="mono font-semibold uppercase text-accent">Target prices</h2>
      <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
        {sorted.map((target) => (
          <li key={target.id} className={`panel relative flex items-center gap-2.5 px-2.5 py-2 ${target.reachedPrice !== null ? 'border-emerald/55' : ''}`}>
            <CardImage src={target.imageUrl} className="w-[42px] rounded-[5px]" fallback={<GameBadge game={target.game} />} />
            <div className="min-w-0 flex-1">
              <Link href={cardHref(slug, target.cardId)} className="block truncate text-sm font-medium after:absolute after:inset-0 after:rounded-lg">
                {target.cardName}
              </Link>
              <p className="mono truncate">
                {targetAsText(target)}
                {target.reachedPrice !== null ? <span className="text-emerald"> · reached at {euros(target.reachedPrice)}</span> : target.now !== null && ` · now ${euros(target.now)}`}
              </p>
            </div>
            <button
              type="button"
              className="press relative z-1 p-2 text-muted"
              aria-label={`Remove the target for ${target.cardName}`}
              disabled={busy}
              onClick={() => startSaving(async () => void (await save(removeTarget(target.id, false))))}
            >
              <Icon name="close" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
