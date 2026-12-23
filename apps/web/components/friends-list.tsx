'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { compareList } from '@/lib/actions'
import { androidAppLink, STAY } from '@/lib/android'
import { GAMES, type GameSlug, slugOf } from '@/lib/games'
import { decodeLink, type SharedLine, type SharedList } from '@/lib/shared-list'
import type { ComparedLine, ListType } from '@/lib/types'
import { CardRow, rowGrid } from './card-row'
import { CardSheet } from './card-sheet'
import { actionButton, FoilBadge, LIST_TYPES, LISTS, Spinner } from './controls'
import { BackBar } from './set-cards'
import { Reload } from './use-change'

type Entry = ComparedLine & Pick<SharedLine, 'quantity' | 'foil'>

const APP_DOWNLOAD = 'https://github.com/AngeloMalada/Tcg-Collection/releases/latest'

/**
 * A friend's list, read from the address after the #, with the cards that make a trade possible
 * first. Shows just the list to people without an account.
 */
export function FriendsList({ lastGame }: { lastGame: GameSlug }) {
  const [list, setList] = useState<SharedList | null>()
  const [entries, setEntries] = useState<Entry[] | null>()
  const [signedIn, setSignedIn] = useState(true)
  const [hash, setHash] = useState('')
  const [appLink, setAppLink] = useState<string | null>(null)
  const [openIndex, setOpenIndex] = useState<number>()
  const [answer, setAnswer] = useState<ListType>()

  useEffect(() => {
    const read = () => {
      const { hash, href } = location
      setHash(hash)
      setAppLink(androidAppLink(hash, APP_DOWNLOAD))
      decodeLink(`tcgvault://list?${hash.slice(1)}`).then(setList)
      // Someone with the Android app expects a friend's link to open there.
      const app = hash.includes(STAY) ? null : androidAppLink(hash, href + STAY)
      if (app) location.replace(app)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const slug = list?.game ? slugOf(list.game) : lastGame
  const { game, short } = GAMES[slug]
  const compare = useCallback(async () => {
    if (!list) return
    const compared = await compareList(game, list.lines)
    setSignedIn(compared.signedIn)
    setEntries(compared.entries.map((c, i) => ({ ...c, quantity: list.lines[i]!.quantity, foil: list.lines[i]!.foil })))
  }, [list, game])
  useEffect(() => {
    compare().catch(() => setEntries(null))
  }, [compare])

  // A list that does not say what it is, is most often someone's trade binder.
  const theirs = answer ?? list?.listType ?? 'TRADE'
  const mine: ListType = theirs === 'TRADE' ? 'WANT' : 'TRADE'
  const listed = (e: Entry) => (theirs === 'TRADE' ? e.want : e.trade)
  const canOffer = (e: Entry) => theirs === 'WANT' && e.owned > 0
  const sorted = entries?.toSorted(
    (a, b) =>
      Number(listed(b) > 0) - Number(listed(a) > 0) ||
      Number(canOffer(b)) - Number(canOffer(a)) ||
      a.name.localeCompare(b.name),
  )
  const matches = entries?.filter((e) => listed(e) > 0).length ?? 0
  const offers = entries?.filter((e) => canOffer(e) && listed(e) === 0).length ?? 0
  const total = list?.lines.reduce((sum, l) => sum + l.quantity, 0) ?? 0
  const accent = LISTS[mine].accent
  const open = openIndex === undefined ? undefined : sorted?.[openIndex]?.card

  return (
    <div style={{ '--accent': `var(--${slug})` } as React.CSSProperties}>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar
            href={signedIn ? `/${slug}/lists` : undefined}
            title={list ? `Friend’s ${LISTS[theirs].name.toLowerCase()}` : 'Shared list'}
            subtitle={
              list && (
                <p className="mono">
                  {short} · {total} card{total === 1 ? '' : 's'}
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
              ? 'This list couldn’t be opened. Ask your friend to share it again.'
              : 'The cards on this list could not be looked up right now. Reload the page to try again.'}
          </p>
        ) : !sorted ? (
          <p className="p-6">
            <Spinner label="Looking up the cards on this list..." />
          </p>
        ) : (
          <>
            {list?.listType === null && (
              <div className="mb-3">
                <p className="mb-2 text-sm text-muted">Is this their want list or their trade list?</p>
                <div role="group" aria-label="Their list" className="flex gap-2">
                  {LIST_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className="pill"
                      aria-pressed={type === theirs}
                      onClick={() => setAnswer(type)}
                    >
                      {LISTS[type].name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {appLink && (
              <a href={appLink} className={`mb-3 ${actionButton()}`}>
                Open in the Android app
              </a>
            )}
            {signedIn ? (
              <div
                className="panel px-3.5 py-3"
                style={matches > 0 ? { borderColor: `color-mix(in srgb, ${accent} 60%, transparent)` } : undefined}
              >
                <p className="text-sm font-semibold" style={matches > 0 ? { color: accent } : undefined}>
                  {matches > 0
                    ? `${matches} card${matches === 1 ? '' : 's'} you${theirs === 'TRADE' ? ' want' : '’re trading'}`
                    : theirs === 'TRADE'
                      ? 'None of their cards are on your want list'
                      : 'None of their wants are on your trade list'}
                </p>
                <p className="text-sm text-dim">
                  {offers > 0
                    ? `You also own ${offers} more they’re looking for.`
                    : `Cards on your ${LISTS[mine].name.toLowerCase()} are shown first.`}
                </p>
              </div>
            ) : (
              <p className="panel px-3.5 py-3 text-sm text-dim">
                <Link href={`/login${hash}`} className="font-semibold text-ink underline underline-offset-4">
                  Sign in
                </Link>{' '}
                to see which of these cards you {theirs === 'TRADE' ? 'want' : 'can offer'}.
              </p>
            )}
            <Reload value={compare}>
              <ul className={rowGrid}>
                {sorted.map((entry, i) => (
                  <CardRow
                    key={i}
                    game={game}
                    name={entry.name}
                    imageUrl={entry.imageUrl}
                    onOpen={entry.card ? () => setOpenIndex(i) : undefined}
                    accent={listed(entry) > 0 ? accent : undefined}
                    details={
                      <>
                        <p className="mono flex items-center gap-1.5">
                          <span className="truncate">
                            {entry.setCode
                              ? `${entry.setCode}${entry.collectorNumber ? ` #${entry.collectorNumber}` : ''}`
                              : 'Any version'}
                          </span>
                          {entry.foil && <FoilBadge game={game} />}
                        </p>
                        {signedIn && <Status entry={entry} theirs={theirs} listed={listed(entry)} />}
                      </>
                    }
                  >
                    <span className="font-mono text-sm font-semibold">{entry.quantity}x</span>
                  </CardRow>
                ))}
              </ul>
              {open && <CardSheet card={open} onClose={() => setOpenIndex(undefined)} />}
            </Reload>
          </>
        )}
      </main>
    </div>
  )
}

function Status({ entry, theirs, listed }: { entry: Entry; theirs: ListType; listed: number }) {
  const [text, color] =
    listed > 0
      ? [
          `On your ${theirs === 'TRADE' ? 'want' : 'trade'} list (${listed})`,
          theirs === 'TRADE' ? 'text-gold' : 'text-emerald',
        ]
      : entry.owned > 0
        ? [`You own ${entry.owned}`, theirs === 'WANT' ? 'text-gold' : 'text-muted']
        : theirs === 'TRADE'
          ? ['Missing from your collection', 'text-dim']
          : ['Not in your collection', 'text-muted']
  return <p className={`truncate text-xs ${color} ${listed > 0 ? 'font-semibold' : ''}`}>{text}</p>
}
