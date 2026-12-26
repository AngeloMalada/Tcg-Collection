'use client'

import { useState } from 'react'
import { changeDeckCard, moveDeckCard, searchCards } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import { cards, countCards, listAsText } from '@/lib/lists'
import type { BuiltDeck, DeckSection } from '@/lib/types'
import { CardRow, rowGrid } from './card-row'
import { CardImage } from './card-sheet'
import { CardVersions } from './card-versions'
import { ProgressBar } from './catalog'
import { ActionLabel, actionButton, EmptyMessage, GameBadge, Menu, SearchBar, Spinner, StepButton, Stepper } from './controls'
import { CopyDeck, DeckForm } from './deck-form'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { ListForm } from './list-form'
import { SECTIONS } from './meta'
import { euros } from './price'
import { BackBar } from './set-cards'
import { share } from './share'
import { save, useChange } from './use-change'
import { useSearch } from './use-search'

type Card = BuiltDeck['cards'][number]
const keyOf = (card: Card) => `${card.section} ${card.name}`

/** The parts a deck has, in order. */
const sectionsOf = (deck: BuiltDeck): DeckSection[] =>
  deck.game === 'YUGIOH' ? ['main', 'extra', 'side'] : deck.format === 'commander' ? ['commander', 'main', 'side'] : ['main', 'side']

/** A deck somebody built: its owner changes it, others look at it or make it theirs. */
export function DeckView({ slug, deck, signedIn }: { slug: GameSlug; deck: BuiltDeck; signedIn: boolean }) {
  const { game } = GAMES[slug]
  const [dialog, setDialog] = useState<'add' | 'edit' | 'list'>()
  const [open, setOpen] = useState<string>()
  const [onlyMissing, setOnlyMissing] = useState(false)
  const total = countCards(deck.cards)
  const owned = deck.cards.reduce((sum, c) => sum + c.owned, 0)
  const sections = [...new Set([...sectionsOf(deck), ...deck.cards.map((c) => c.section)])]
  const flawed = new Set(deck.problems?.flatMap((p) => p.cards))

  const asText = () =>
    sections
      .map((section) => [section, deck.cards.filter((c) => c.section === section)] as const)
      .filter(([, of]) => of.length > 0)
      .map(([section, of]) => `${SECTIONS[section]}\n${listAsText(of.map((c) => ({ cardName: c.name, quantity: c.quantity })))}`)
      .join('\n\n')
  const shareMenu = (
    <Menu
      label="Share"
      className={actionButton()}
      items={[
        {
          key: 'link',
          label: 'Share link',
          onSelect: () =>
            share(`${deck.name}: ${location.origin}/decks/${deck.id}`, deck.public ? 'Link copied. Anyone who has it can see the deck.' : 'Link copied. Make the deck public so that others can open it.'),
        },
        { key: 'text', label: 'Share as text', onSelect: () => share(asText(), 'Decklist copied as text.') },
      ]}
    >
      <ActionLabel icon="share">Share</ActionLabel>
    </Menu>
  )
  return (
    <>
      <header className="sticky top-0 z-10 bg-bg">
        <div className="page">
          <BackBar
            href={signedIn ? `/app/${slug}/decks` : undefined}
            title={deck.name}
            subtitle={
              <p className="mono truncate">
                {[deck.formatName, cards(total), deck.mine ? (deck.public ? 'Public' : 'Private') : `by ${deck.owner}`].join(' · ')}
              </p>
            }
          />
        </div>
        <ProgressBar value={total > 0 ? owned / total : 0} className="h-0.5" />
      </header>
      <main className="enter page pt-3 pb-28">
        <div className={`mb-2.5 grid gap-2 ${deck.mine ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {deck.mine ? (
            <>
              <button type="button" className={actionButton(true)} onClick={() => setDialog('add')}>
                <ActionLabel icon="add">Add cards</ActionLabel>
              </button>
              {shareMenu}
              <button type="button" className={actionButton()} onClick={() => setDialog('edit')}>
                <ActionLabel icon="settings">Edit</ActionLabel>
              </button>
            </>
          ) : (
            <>
              {signedIn ? (
                <CopyDeck slug={slug} deck={deck} />
              ) : (
                <a href={`/app/login?next=/decks/${deck.id}`} className={actionButton(true)}>
                  Sign in to build it
                </a>
              )}
              {shareMenu}
            </>
          )}
        </div>
        {total > 0 && <Rules deck={deck} />}
        {total > 0 && signedIn && (
          <section className="panel mb-2.5 px-3.5 py-3" aria-label="What is missing">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{owned === total ? 'You own every card' : `Missing ${cards(total - owned)}`}</p>
                <p className="mt-0.5 text-sm text-muted">
                  {owned < total && deck.missingPrice > 0 && `About ${euros(deck.missingPrice)} to complete. `}
                  {deck.price > 0 ? `The deck costs about ${euros(deck.price)}.` : 'Prices are not known right now.'}
                </p>
              </div>
              {owned < total && (
                <button type="button" className="pill" aria-pressed={onlyMissing} onClick={() => setOnlyMissing(!onlyMissing)}>
                  Show missing
                </button>
              )}
            </div>
            {owned < total && (
              <button type="button" className={`mt-2.5 ${actionButton()}`} onClick={() => setDialog('list')}>
                <ActionLabel icon="lists">Put them on a want list</ActionLabel>
              </button>
            )}
          </section>
        )}
        {total === 0 && (
          <EmptyMessage title="This deck is empty">
            {deck.mine ? 'Use Add cards to search for any card. Copies of any version count as owned.' : 'There are no cards in it yet.'}
          </EmptyMessage>
        )}
        {sections.map((section) => {
          const shown = deck.cards.filter((c) => c.section === section && (!onlyMissing || c.owned < c.quantity))
          return (
            shown.length > 0 && (
              <section key={section}>
                <h2 className="mono mt-5 flex justify-between font-semibold uppercase text-accent">
                  {SECTIONS[section]}
                  <span>{countCards(shown)}</span>
                </h2>
                <ul className={rowGrid}>
                  {shown.map((card) => (
                    <DeckCard
                      key={keyOf(card)}
                      deck={deck}
                      card={card}
                      sections={sections}
                      signedIn={signedIn}
                      isFlawed={flawed.has(card.name)}
                      onOpen={() => setOpen(card.name)}
                    />
                  ))}
                </ul>
              </section>
            )
          )
        })}
      </main>
      {open && <CardVersions game={game} name={open} signedIn={signedIn} onClose={() => setOpen(undefined)} />}
      {dialog === 'add' && <AddToDeck slug={slug} deck={deck} sections={sections} onClose={() => setDialog(undefined)} />}
      {dialog === 'edit' && <DeckForm slug={slug} formats={deck.formats} deck={deck} onClose={() => setDialog(undefined)} />}
      {dialog === 'list' && (
        <ListForm slug={slug} deck={{ id: deck.id, name: deck.name, cards: total, missing: total - owned }} missingOnly onClose={() => setDialog(undefined)} />
      )}
    </>
  )
}

/** Whether the deck may be played in its format, and what is in the way. */
function Rules({ deck }: { deck: BuiltDeck }) {
  const { problems, formatName, format } = deck
  if (format === 'CASUAL') return null
  if (problems === null) return <p className="panel mb-2.5 px-3.5 py-3 text-sm text-muted">The rules of {formatName} could not be checked right now.</p>
  if (problems.length === 0) {
    return (
      <p className="panel mb-2.5 flex items-center gap-2 border-emerald/55 px-3.5 py-3 text-sm font-semibold text-emerald">
        <Icon name="check" className="size-4" />
        Legal in {formatName}
      </p>
    )
  }
  return (
    <section className="panel mb-2.5 border-gold/55 px-3.5 py-3 text-sm" aria-label="Rules">
      <p className="font-semibold text-gold">Not legal in {formatName} yet</p>
      <ul className="mt-1 grid gap-1">
        {problems.map(({ text, cards }) => (
          <li key={text}>
            {text}
            {cards.length > 0 && <span className="text-muted">: {cards.join(', ')}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

function DeckCard(props: { deck: BuiltDeck; card: Card; sections: DeckSection[]; signedIn: boolean; isFlawed: boolean; onOpen: () => void }) {
  const { deck, card, sections, signedIn } = props
  const [quantity, change] = useChange(card.quantity)
  const { section, name } = card
  const others = sections.filter((s) => s !== section)
  return (
    <CardRow
      game={deck.game}
      name={deck.mine ? name : `${quantity}× ${name}`}
      imageUrl={card.imageUrl}
      onOpen={props.onOpen}
      accent={props.isFlawed ? 'var(--gold)' : undefined}
      details={
        <>
          <p className="truncate text-xs text-muted">{card.cardType}</p>
          <p className="flex items-baseline gap-2 font-mono text-xs">
            {card.price && <span>{euros(card.price.amount)}</span>}
            {signedIn && <span className={card.owned >= quantity ? 'text-emerald' : 'text-muted'}>Own {Math.min(card.owned, quantity)}/{quantity}</span>}
          </p>
        </>
      }
    >
      {deck.mine && (
        <>
          <Menu
            label={`Move ${name}`}
            align="right"
            className="press flex size-8 items-center justify-center text-muted"
            items={[
              ...others.map((to) => ({
                key: to,
                label: `Move to ${SECTIONS[to].toLowerCase()}`,
                onSelect: () => void save(moveDeckCard(deck.id, name, quantity, section, to)),
              })),
              { key: 'remove', label: 'Remove from deck', onSelect: () => change(0, () => changeDeckCard(deck.id, { section, name, delta: -quantity })) },
            ]}
          >
            <Icon name="more" />
          </Menu>
          <Stepper
            value={quantity}
            of={`${name} in the deck`}
            onStep={(delta) => change(quantity + delta, () => changeDeckCard(deck.id, { section, name, delta }))}
          />
        </>
      )}
    </CardRow>
  )
}

/** Looks cards up by name and puts them in the deck. Stays open, as a deck needs many. */
function AddToDeck({ slug, deck, sections, onClose }: { slug: GameSlug; deck: BuiltDeck; sections: DeckSection[]; onClose: () => void }) {
  const { game } = GAMES[slug]
  const [query, setQuery] = useState('')
  /** Null for the main or extra deck, whichever a card belongs in. */
  const [section, setSection] = useState<DeckSection | null>(null)
  const { wanted, enough, searching, found } = useSearch(game, query, searchCards)
  const choices: [DeckSection | null, string][] = [
    [null, slug === 'yugioh' ? 'Main or extra' : 'Main deck'],
    ...sections.filter((s) => s === 'side' || s === 'commander').map((s): [DeckSection, string] => [s, SECTIONS[s]]),
  ]
  const note = 'py-3 text-sm text-muted'
  return (
    <Dialog title={`Add to ${deck.name}`} onClose={onClose}>
      <SearchBar value={query} onChange={setQuery} placeholder="Card name..." autoFocus />
      <div role="group" aria-label="Where to" className="mt-2 flex flex-wrap gap-1.5">
        {choices.map(([key, name]) => (
          <button key={name} type="button" className="pill" aria-pressed={key === section} onClick={() => setSection(key)}>
            {name}
          </button>
        ))}
      </div>
      <div className="mt-2 min-h-72">
        {!enough ? (
          <p className={note}>Type at least two letters.</p>
        ) : searching && !found?.length ? (
          <p className="py-3">
            <Spinner label="Searching..." />
          </p>
        ) : !found ? (
          <p className={note}>Search is not available right now. Please try again.</p>
        ) : found.length === 0 ? (
          <p className={note}>No cards match “{wanted}”.</p>
        ) : (
          <ul className="grid gap-1.5">
            {found.map((card) => (
              <FoundCard key={card.name} game={game} card={card} deck={deck} section={section} />
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  )
}

function FoundCard(props: { game: BuiltDeck['game']; card: Awaited<ReturnType<typeof searchCards>>[number]; deck: BuiltDeck; section: DeckSection | null }) {
  const { game, card, deck, section } = props
  const inside = deck.cards.filter((c) => c.name === card.name).reduce((sum, c) => sum + c.quantity, 0)
  const [quantity, change, pending] = useChange(inside)
  return (
    <li className="flex items-center gap-2.5 rounded-lg border border-border bg-raised px-2.5 py-1.5">
      <CardImage src={card.imageUrl} className="w-9 rounded" fallback={<GameBadge game={game} />} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{card.name}</p>
        <p className="truncate text-xs text-muted">
          {card.owned > 0 && <span className="text-emerald">Own {card.owned} · </span>}
          {card.cardType}
        </p>
      </div>
      {quantity > 0 && <span className="font-mono text-sm font-semibold text-accent">{quantity}</span>}
      <StepButton
        icon="add"
        primary
        label={`Add ${card.name}`}
        disabled={pending}
        onClick={() => change(quantity + 1, () => changeDeckCard(deck.id, { section, name: card.name, delta: 1 }))}
      />
    </li>
  )
}
