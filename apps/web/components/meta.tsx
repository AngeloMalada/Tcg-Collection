'use client'

import Link from 'next/link'
import { useState } from 'react'
import { cards, countCards } from '@/lib/lists'
import type { MetaDeck, MetaDeckSummary, Ranking } from '@/lib/types'
import { CardRow, rowGrid } from './card-row'
import { CardVersions } from './card-versions'
import { CardImage } from './card-sheet'
import { ProgressBar } from './catalog'
import { ActionLabel, actionButton, CodeBadge, EmptyMessage } from './controls'
import { Icon } from './icons'
import { ListForm } from './list-form'
import { BackBar } from './set-cards'

/*
 * The decks that do well in Yu-Gi-Oh! tournaments: the ranking in the catalog, the decks of an
 * archetype, and one deck.
 */

const RANKING_URL = 'https://ygoprodeck.com/tournaments/top-archetypes/'
const archetypeHref = (name: string) => `/app/yugioh/meta/${encodeURIComponent(name)}`

function SourceLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
      {children}
    </a>
  )
}

export function MetaCredit({ ranking }: { ranking: Ranking }) {
  const since = new Date(`${ranking.since}T00:00:00Z`)
  const date = Number.isNaN(since.getTime())
    ? ''
    : ` since ${since.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`
  return (
    <p className="mt-3 text-sm text-dim">
      Most top places in TCG tournaments{date}. Results from <SourceLink href={RANKING_URL}>YGOPRODeck</SourceLink>.
    </p>
  )
}

export function ArchetypeCard(props: { archetype: Ranking['archetypes'][number]; rank: number; total: number }) {
  const { archetype, rank, total } = props
  const share = archetype.decks / total
  return (
    <li className="panel relative flex items-center gap-3 px-2.5 py-2 transition-colors hover:border-muted">
      <span className="w-5 shrink-0 text-center font-mono text-xs text-muted">{rank}</span>
      <CardImage src={archetype.imageUrl} className="w-[42px] rounded-[5px]" fallback={<CodeBadge>YGO</CodeBadge>} />
      <div className="min-w-0 flex-1">
        {/* The link covers the whole card. */}
        <Link
          href={archetypeHref(archetype.name)}
          prefetch={false}
          className="block truncate text-sm font-semibold after:absolute after:inset-0 after:rounded-lg"
        >
          {archetype.name}
        </Link>
        <div className="mt-2 flex items-center gap-3 font-mono text-xs text-muted">
          <ProgressBar value={share} className="h-[3px] flex-1 rounded-full" />
          <span className="text-ink">{(share * 100).toFixed(1)}%</span>
          <span>{archetype.decks} tops</span>
        </div>
      </div>
    </li>
  )
}

const place = (deck: MetaDeckSummary) => [deck.placement, deck.players && `${deck.players} players`].filter(Boolean).join(' · ')

export function ArchetypeDecks({ archetype, decks }: { archetype: string; decks: MetaDeckSummary[] }) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar
            href="/app/yugioh/sets"
            title={archetype}
            subtitle={<p className="mono">{decks.length} tournament decklists</p>}
          />
        </div>
      </header>
      <main className="enter page pt-3 pb-28">
        {decks.length === 0 ? (
          <EmptyMessage title="No decklists yet">None of the players has published theirs.</EmptyMessage>
        ) : (
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {decks.map((deck) => (
              <li key={deck.id} className="panel relative px-3 py-2.5 transition-colors hover:border-muted">
                <div className="flex items-center gap-2">
                  <Link
                    href={`${archetypeHref(archetype)}/${deck.id}`}
                    prefetch={false}
                    className="min-w-0 flex-1 truncate text-sm font-semibold after:absolute after:inset-0 after:rounded-lg"
                  >
                    {deck.name}
                  </Link>
                  <span className={`shrink-0 text-xs font-semibold ${deck.placement === 'Winner' ? 'text-gold' : 'text-dim'}`}>
                    {deck.placement}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-dim">
                  {deck.tournament}
                  {deck.players && ` · ${deck.players} players`}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted">{[deck.player, deck.played].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-5 text-sm text-muted">
          Decklists from <SourceLink href={RANKING_URL}>YGOPRODeck</SourceLink>.
        </p>
      </main>
    </>
  )
}

const SECTIONS = { main: 'Main deck', extra: 'Extra deck', side: 'Side deck' } as const

export function MetaDeckView({ archetype, deck }: { archetype: string; deck: MetaDeck }) {
  const [creating, setCreating] = useState(false)
  /** The name of the card that is open. */
  const [open, setOpen] = useState<string>()
  const total = countCards(deck.cards)
  const owned = deck.cards.reduce((sum, card) => sum + card.owned, 0)
  return (
    <>
      <header className="sticky top-0 z-10 bg-bg">
        <div className="page">
          <BackBar
            href={archetypeHref(archetype)}
            title={deck.name}
            subtitle={
              <p className={`mono ${owned > 0 ? 'text-emerald' : ''}`}>
                You own {owned} of {cards(total)}
              </p>
            }
          />
        </div>
        <ProgressBar value={owned / total} className="h-0.5" />
      </header>
      <main className="enter page pt-3 pb-28">
        <div className="gap-4 sm:flex sm:items-center sm:justify-between">
          <div className="min-w-0 text-sm">
            <p className="font-medium">{deck.tournament}</p>
            <p className="mt-0.5 text-dim">{[place(deck), deck.player].filter(Boolean).join(' · ')}</p>
            <p className="mt-0.5 text-muted">
              From <SourceLink href={deck.url}>YGOPRODeck</SourceLink>. Copies of any version count as owned.
            </p>
          </div>
          <div className="mt-3 shrink-0 sm:mt-0 sm:w-52">
            <button type="button" className={actionButton(true)} onClick={() => setCreating(true)}>
              <ActionLabel icon="add">Create list</ActionLabel>
            </button>
          </div>
        </div>
        {(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((section) => {
          const shown = deck.cards.filter((card) => card.section === section)
          return (
            shown.length > 0 && (
              <section key={section}>
                <h2 className="mono mt-5 flex justify-between font-semibold uppercase">
                  {SECTIONS[section]}
                  <span>{countCards(shown)}</span>
                </h2>
                <ul className={rowGrid}>
                  {shown.map((card) => (
                    <CardRow
                      key={card.name}
                      game="YUGIOH"
                      name={`${card.quantity}× ${card.name}`}
                      imageUrl={card.imageUrl}
                      details={<p className="truncate text-xs text-muted">{card.cardType}</p>}
                      onOpen={() => setOpen(card.name)}
                    >
                      <span
                        className={`flex items-center gap-1 pr-1 font-mono text-xs font-semibold ${card.owned > 0 ? 'text-emerald' : 'text-muted'}`}
                        aria-label={`${card.owned} of ${card.quantity} owned`}
                      >
                        {card.owned === card.quantity && <Icon name="check" className="size-3.5" />}
                        {card.owned}/{card.quantity}
                      </span>
                    </CardRow>
                  ))}
                </ul>
              </section>
            )
          )
        })}
      </main>
      {open && <CardVersions game="YUGIOH" name={open} signedIn onClose={() => setOpen(undefined)} />}
      {creating && (
        <ListForm
          slug="yugioh"
          deck={{ id: deck.id, name: deck.name, cards: total, missing: total - owned }}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  )
}
