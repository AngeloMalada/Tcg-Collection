'use client'

import { useEffect, useState } from 'react'
import { readSharedList } from '@/lib/actions'
import { GAMES, type GameSlug, slugOf } from '@/lib/games'
import { cards, countCards } from '@/lib/lists'
import { decodeLink, type SharedList } from '@/lib/shared-list'
import type { SharedEntry } from '@/lib/types'
import { CardRow, rowGrid } from './card-row'
import { FoilBadge, Spinner } from './controls'
import { BackBar } from './set-cards'

const TITLES = { WANT: 'Want list', TRADE: 'Trade list' }

/** A list from a link of an old app version, which carries the cards after the #. */
export function OldSharedList({ lastGame }: { lastGame: GameSlug }) {
  const [list, setList] = useState<SharedList | null>()
  const [entries, setEntries] = useState<SharedEntry[] | null>()
  const slug = list?.game ? slugOf(list.game) : lastGame
  const { game, short } = GAMES[slug]

  useEffect(() => {
    const read = () => decodeLink(`/list${location.hash}`).then(setList)
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  useEffect(() => {
    if (!list) return
    let current = true
    readSharedList(game, list.lines).then(
      (found) => current && setEntries(found),
      () => current && setEntries(null),
    )
    return () => {
      current = false
    }
  }, [list, game])

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar
            title={list?.listType ? TITLES[list.listType] : 'Shared list'}
            subtitle={
              list && (
                <p className="mono">
                  {short} · {cards(countCards(list.lines))}
                </p>
              )
            }
          />
        </div>
      </header>
      <main className="page pt-3 pb-16">
        {list === null || entries === null ? (
          <p className="panel p-6 text-sm text-muted">
            {list === null
              ? 'This list couldn’t be opened. Ask for a new link to it.'
              : 'The cards on this list could not be looked up right now. Reload the page to try again.'}
          </p>
        ) : !list || !entries ? (
          <p className="p-6">
            <Spinner label="Looking up the cards on this list..." />
          </p>
        ) : (
          <ul className={`enter ${rowGrid}`}>
            {entries.map((entry, i) => (
              <CardRow
                key={i}
                game={game}
                name={entry.name}
                imageUrl={entry.imageUrl}
                details={
                  <p className="mono flex items-center gap-1.5">
                    <span className="truncate">
                      {entry.setCode
                        ? `${entry.setCode}${entry.collectorNumber ? ` #${entry.collectorNumber}` : ''}`
                        : 'Any version'}
                    </span>
                    {list.lines[i]?.foil && <FoilBadge game={game} />}
                  </p>
                }
              >
                <span className="font-mono text-sm font-semibold">{list.lines[i]?.quantity}x</span>
              </CardRow>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}
