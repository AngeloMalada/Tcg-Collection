'use client'

import Link from 'next/link'
import { useState } from 'react'
import { archetypeOf, type GameSlug, GAMES } from '@/lib/games'
import { cards, countCards } from '@/lib/lists'
import type { MetaDeck, MetaDeckSummary, Ranking } from '@/lib/types'
import { CardRow, rowGrid } from './card-row'
import { CardVersions } from './card-versions'
import { CopyDeck } from './deck-form'
import { CardImage } from './card-sheet'
import { ProgressBar } from './catalog'
import { ActionLabel, actionButton, EmptyMessage, GameBadge } from './controls'
import { Icon } from './icons'
import { ListForm } from './list-form'
import { BackBar } from './set-cards'

/*
 * The decks that do well in tournaments: the ranking among the decks, the decks of an
 * archetype, and one deck.
 */

/** Both want to be named wherever their results are shown. */
const SOURCES = {
  yugioh: { name: 'YGOPRODeck', url: 'https://ygoprodeck.com/tournaments/top-archetypes/', what: 'TCG tournaments' },
  mtg: { name: 'TopDeck.gg', url: 'https://topdeck.gg', what: 'tournaments of 16 players or more' },
}
const archetypeHref = (id: string) => `/app/${archetypeOf(id).slug}/meta/${encodeURIComponent(id)}`

function SourceLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
      {children}
    </a>
  )
}

export function MetaCredit({ slug, ranking }: { slug: GameSlug; ranking: Ranking }) {
  const { name, url, what } = SOURCES[slug]
  const since = new Date(`${ranking.since}T00:00:00Z`)
  const date = Number.isNaN(since.getTime())
    ? ''
    : ` since ${since.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`
  return (
    <p className="mt-3 text-sm text-dim">
      Most top places in {what}
      {date}. Results from <SourceLink href={url}>{name}</SourceLink>.
    </p>
  )
}

export function ArchetypeCard(props: { id: string; archetype: Ranking['archetypes'][number]; rank: number; total: number }) {
  const { id, archetype, rank, total } = props
  const share = archetype.decks / total
  return (
    <li className="panel relative flex items-center gap-3 px-2.5 py-2 transition-colors hover:border-muted">
      <span className="w-5 shrink-0 text-center font-mono text-xs text-muted">{rank}</span>
      <CardImage src={archetype.imageUrl} className="w-[42px] rounded-[5px]" fallback={<GameBadge game={GAMES[archetypeOf(id).slug].game} />} />
      <div className="min-w-0 flex-1">
        {/* The link covers the whole card. */}
        <Link
          href={archetypeHref(id)}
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
  const { slug, name } = archetypeOf(archetype)
  const source = SOURCES[slug]
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar
            href={`/app/${slug}/decks`}
            title={name}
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
                    href={`${archetypeHref(archetype)}/${encodeURIComponent(deck.id)}`}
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
          Decklists from <SourceLink href={source.url}>{source.name}</SourceLink>.
        </p>
      </main>
    </>
  )
}

export const SECTIONS = { commander: 'Commander', main: 'Main deck', extra: 'Extra deck', side: 'Side deck' } as const

export function MetaDeckView({ archetype, deck }: { archetype: string; deck: MetaDeck }) {
  const { slug } = archetypeOf(archetype)
  const { game } = GAMES[slug]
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
              From <SourceLink href={deck.url}>{SOURCES[slug].name}</SourceLink>. Copies of any version count as owned.
            </p>
          </div>
          <div className="mt-3 grid shrink-0 grid-cols-2 gap-2 sm:mt-0 sm:w-80">
            <CopyDeck slug={slug} deck={{ id: deck.id, name: deck.name }} />
            <button type="button" className={actionButton()} onClick={() => setCreating(true)}>
              <ActionLabel icon="add">Create list</ActionLabel>
            </button>
          </div>
        </div>
        {(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((section) => {
          const shown = deck.cards.filter((card) => card.section === section)
          return (
            shown.length > 0 && (
              <section key={section}>
                <h2 className="mono mt-5 flex justify-between font-semibold uppercase text-accent">
                  {SECTIONS[section]}
                  <span>{countCards(shown)}</span>
                </h2>
                <ul className={rowGrid}>
                  {shown.map((card) => (
                    <CardRow
                      key={card.name}
                      game={game}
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
      {open && <CardVersions game={game} name={open} signedIn onClose={() => setOpen(undefined)} />}
      {creating && (
        <ListForm
          slug={slug}
          deck={{ id: deck.id, name: deck.name, cards: total, missing: total - owned }}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  )
}
