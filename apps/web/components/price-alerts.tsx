'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { GameSlug } from '@/lib/games'
import { shortDate } from '@/lib/portfolio'
import type { PriceAlert } from '@/lib/types'
import { CardRow } from './card-row'
import { CardSheet } from './card-sheet'
import { CardVersions } from './card-versions'
import { percent, tone } from './portfolio'
import { euros } from './price'

const SHOWN = 4

/** The price changes the user was told about lately. */
export function PriceAlerts({ slug, alerts }: { slug: GameSlug; alerts: PriceAlert[] }) {
  const [all, setAll] = useState(false)
  const [openId, setOpenId] = useState<number>()
  const open = alerts.find((a) => a.id === openId)
  const close = () => setOpenId(undefined)
  if (alerts.length === 0) return null
  return (
    <section className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="mono font-semibold uppercase text-accent">Price alerts</h2>
        <Link href={`/app/${slug}/settings`} className="text-sm text-muted underline underline-offset-4">
          Settings
        </Link>
      </div>
      <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
        {alerts.slice(0, all ? undefined : SHOWN).map((alert) => (
          <CardRow
            key={alert.id}
            game={alert.game}
            name={alert.cardName}
            imageUrl={alert.card?.imageUrl}
            onOpen={() => setOpenId(alert.id)}
            details={
              <>
                <p className="mono truncate">
                  {shortDate(alert.day)} · {alert.source === 'WANTS' ? 'Wanted' : 'In collection'}
                  {alert.card ? ` · ${alert.card.setCode}` : ' · Any version'}
                  {alert.foil && ' · Foil'}
                </p>
                <p className="mono truncate">
                  {euros(alert.from)} → {euros(alert.to)}
                </p>
              </>
            }
          >
            <span className={`font-mono text-sm font-medium ${tone(alert.to - alert.from)}`}>
              {alert.to > alert.from ? '▲' : '▼'} {percent(alert.to / alert.from - 1)}
            </span>
          </CardRow>
        ))}
      </ul>
      {!all && alerts.length > SHOWN && (
        <button className="mt-2 h-10 text-sm font-medium" onClick={() => setAll(true)}>
          Show all {alerts.length}
        </button>
      )}
      {open &&
        (open.card ? (
          <CardSheet card={open.card} onClose={close} />
        ) : (
          <CardVersions game={open.game} name={open.cardName} signedIn onClose={close} />
        ))}
    </section>
  )
}
