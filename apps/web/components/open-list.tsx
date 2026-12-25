'use client'

import { search } from '@tcg-collection/api/search'
import Link from 'next/link'
import { type ReactNode, useDeferredValue, useEffect, useState } from 'react'
import { changeList, followList } from '@/lib/actions'
import { androidAppLink } from '@/lib/android'
import { ENTRY_SORTS, type EntrySort, sortEntries } from '@/lib/cards'
import { GAMES, type GameSlug } from '@/lib/games'
import { cards, countCards, LIST_TYPES, listAsText, totalPrice } from '@/lib/lists'
import type { ListEntry, OpenedList } from '@/lib/types'
import { AddCard } from './add-card'
import { CardRow, rowGrid } from './card-row'
import { CardSheet } from './card-sheet'
import { CardVersions } from './card-versions'
import { ActionLabel, actionButton, EmptyMessage, FoilBadge, ListBadge, Menu, SearchBar, Stepper } from './controls'
import { ListForm } from './list-form'
import { useGlide } from './motion'
import { euros, Price } from './price'
import { BackBar } from './set-cards'
import { besideSearch, SortMenu } from './sort-menu'
import { toast } from './toast'
import { useChange } from './use-change'
import { useGrowing, useRemembered } from './use-remembered'

type List = OpenedList['list']

const TRADES_FIRST = { trades: { label: 'Possible trades first', short: 'Trades' }, ...ENTRY_SORTS }

/** Hands [text] to the phone's share menu, or copies it where people paste into a chat themselves. */
async function share(text: string, copied: string) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    await navigator.share({ text }).catch(() => {}) // closing the menu is not an error
    return
  }
  await navigator.clipboard.writeText(text).then(
    () => toast(copied),
    () => toast('Your browser did not allow copying.'),
  )
}

/** Copies of [entry] on the visitor's lists that match a want or trade list of someone else. */
const matching = (list: List, entry: ListEntry) =>
  list.type === 'TRADE' ? entry.want : list.type === 'WANT' ? entry.trade : 0

/** A list as its owner edits it, or as others see it: with what makes a trade possible first. */
export function OpenList({ slug, list, entries, signedIn }: { slug: GameSlug } & OpenedList) {
  const [query, setQuery] = useState('')
  const [chosenSort, setSort] = useRemembered<EntrySort | 'trades'>('list:sort', 'trades')
  const [dialog, setDialog] = useState<'add' | 'edit'>()
  const glide = useGlide()
  const [opened, setOpened] = useState<ListEntry>()

  // Everything on an own list, or one that is neither want nor trade, is as good as the rest.
  const canTrade = !list.mine && list.type !== 'OTHER'
  const sort = chosenSort === 'trades' && !canTrade ? 'name' : chosenSort

  const canOffer = (e: ListEntry) => list.type === 'WANT' && e.owned > 0
  const byTrades = !canTrade
    ? entries
    : entries.toSorted(
        (a, b) =>
          Number(matching(list, b) > 0) - Number(matching(list, a) > 0) || Number(canOffer(b)) - Number(canOffer(a)),
      )
  const wanted = useDeferredValue(query)
  const found = search(byTrades, wanted, (e) => [e.cardName, e.card?.setCode ?? '', e.card?.setName ?? ''])
  const sorted =
    sort === 'trades' || (wanted.trim() && sort === 'name')
      ? found // while searching, the best matches first
      : sortEntries(found, sort, (e) => ({ ...e, name: e.cardName }))
  const [visible, end] = useGrowing(sorted, `list:${list.id}`, `${wanted}|${sort}`)
  const keyOf = (e: ListEntry) => `${e.foil}|${e.entryKey}`
  // A card may leave the list while it is open: a list of missing cards does without those just collected.
  const open = opened && (entries.find((e) => keyOf(e) === keyOf(opened)) ?? opened)
  const count = countCards(entries)

  const shareLink = () =>
    share(
      `${list.name} (${cards(count)}): ${location.origin}/lists/${list.id}`,
      list.public
        ? 'Link copied. Anyone who has it can see the list.'
        : 'Link copied. Only people the list is shared with can open it.',
    )
  const shareMenu = (
    <Menu
      label="Share"
      className={actionButton()}
      items={[
        { key: 'link', label: 'Share link', onSelect: shareLink },
        {
          key: 'text',
          label: 'Share as text',
          onSelect: () => share(listAsText(entries), 'List copied as text.'),
        },
      ]}
    >
      <ActionLabel icon="share">Share</ActionLabel>
    </Menu>
  )

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar
            href={signedIn ? `/app/${slug}/lists` : undefined}
            title={list.name}
            subtitle={
              <p className="mono flex gap-1.5">
                <ListBadge type={list.type} />
                <span className="truncate">
                  {GAMES[slug].short} · {cards(count)} ·{' '}
                  {list.mine ? (list.public ? 'Public' : 'Private') : `by ${list.owner}`}
                </span>
              </p>
            }
          />
        </div>
      </header>
      <main className="enter page pt-3 pb-28">
        {list.mine ? (
          <div className="mb-2.5 grid grid-cols-3 gap-2">
            <button type="button" className={actionButton(true)} onClick={() => setDialog('add')}>
              <ActionLabel icon="add">Add card</ActionLabel>
            </button>
            {shareMenu}
            <button type="button" className={actionButton()} onClick={() => setDialog('edit')}>
              <ActionLabel icon="settings">Edit list</ActionLabel>
            </button>
          </div>
        ) : (
          <>
            <div className="mb-2.5 grid grid-cols-2 gap-2">
              <FollowButton list={list} signedIn={signedIn} />
              {shareMenu}
            </div>
            <AppLink listId={list.id} />
            {signedIn && list.type !== 'OTHER' && entries.length > 0 && (
              <Summary list={list} entries={entries} canOffer={canOffer} />
            )}
          </>
        )}
        {entries.length > 0 && <Total entries={entries} />}
        {entries.length === 0 ? (
          <EmptyMessage title={list.missingOnly ? 'No cards are missing' : 'This list is empty'}>
            {list.missingOnly
              ? 'Every card of it is in the collection.'
              : list.mine
              ? 'Use Add card to search for any card, in any version or a specific printing.'
              : 'There are no cards on it yet.'}
          </EmptyMessage>
        ) : (
          <div className="flex gap-2">
            <SearchBar value={query} onChange={setQuery} placeholder="Search this list..." />
            {canTrade ? (
              <SortMenu sorts={TRADES_FIRST} value={sort} onChange={setSort} className={besideSearch} />
            ) : (
              <SortMenu sorts={ENTRY_SORTS} value={sort as EntrySort} onChange={setSort} className={besideSearch} />
            )}
          </div>
        )}
        {entries.length > 0 && found.length === 0 && (
          <EmptyMessage title="No matching cards">Nothing on this list matches “{wanted.trim()}”.</EmptyMessage>
        )}
        <ul ref={glide} className={rowGrid}>
          {visible.map((entry) => {
            const onOpen = () => setOpened(entry)
            return list.mine ? (
              <OwnEntry key={keyOf(entry)} list={list} entry={entry} onOpen={onOpen} />
            ) : (
              <TheirEntry key={keyOf(entry)} list={list} entry={entry} onOpen={onOpen} signedIn={signedIn} />
            )
          })}
        </ul>
        <div ref={end} />
      </main>
      {open?.card && <CardSheet card={open.card} signedIn={signedIn} onClose={() => setOpened(undefined)} />}
      {open && !open.card && (
        <CardVersions game={list.game} name={open.cardName} signedIn={signedIn} onClose={() => setOpened(undefined)} />
      )}
      {dialog === 'add' && <AddCard slug={slug} list={list} onClose={() => setDialog(undefined)} />}
      {dialog === 'edit' && <ListForm slug={slug} list={list} onClose={() => setDialog(undefined)} />}
    </>
  )
}

function FollowButton({ list, signedIn }: { list: List; signedIn: boolean }) {
  const [following, change] = useChange(list.following)
  if (!signedIn) {
    return (
      <Link href={`/app/login?next=/lists/${list.id}`} className={actionButton(true)}>
        Sign in to follow
      </Link>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={following}
      className={actionButton(!following)}
      onClick={() =>
        change(
          !following,
          () => followList(list.id, !following),
          following ? undefined : `You follow ${list.name} now. Find it on the Lists tab.`,
        )
      }
    >
      <ActionLabel icon={following ? 'check' : 'add'}>{following ? 'Following' : 'Follow'}</ActionLabel>
    </button>
  )
}

/** Links open in the Android app by themselves; this is for phones where they did not. */
function AppLink({ listId }: { listId: string }) {
  const [href, setHref] = useState<string | null>(null)
  useEffect(() => setHref(androidAppLink(listId)), [listId])
  return (
    href && (
      <a href={href} className={`mb-2.5 ${actionButton()}`}>
        Open in the Android app
      </a>
    )
  )
}

/** Which of the cards on someone's want or trade list could change hands. */
function Summary(props: { list: List; entries: ListEntry[]; canOffer: (entry: ListEntry) => boolean }) {
  const { list, entries } = props
  const wants = list.type === 'WANT'
  const matches = entries.filter((e) => matching(list, e) > 0).length
  const offers = entries.filter((e) => props.canOffer(e) && matching(list, e) === 0).length
  const { accent } = LIST_TYPES[wants ? 'TRADE' : 'WANT']
  return (
    <div
      className="panel mb-2.5 px-3.5 py-3"
      style={matches > 0 ? { borderColor: `color-mix(in srgb, ${accent} 60%, transparent)` } : undefined}
    >
      <p className="text-sm font-semibold" style={matches > 0 ? { color: accent } : undefined}>
        {matches > 0
          ? `${cards(matches)} you${wants ? '’re trading' : ' want'}`
          : `None of these cards are on your ${wants ? 'trade' : 'want'} lists`}
      </p>
      {(offers > 0 || matches > 0) && (
        <p className="text-sm text-dim">
          {offers > 0
            ? `You${matches > 0 ? ' also' : ''} own ${offers} ${matches > 0 ? 'more ' : ''}they’re looking for.`
            : 'They are shown first.'}
        </p>
      )}
    </div>
  )
}

/** What to ask for the whole list, or to expect when buying it. */
function Total({ entries }: { entries: ListEntry[] }) {
  const { amount, unpriced } = totalPrice(entries)
  if (unpriced === countCards(entries)) return null
  return (
    <div className="panel mb-2.5 flex items-center justify-between gap-3 px-3.5 py-3">
      <div>
        <p className="text-sm font-semibold">Total price</p>
        {unpriced > 0 && <p className="text-xs text-muted">Without {cards(unpriced)} of unknown price</p>}
      </div>
      <p className="shrink-0 text-xl font-semibold">{euros(amount)}</p>
    </div>
  )
}

function Printing({ entry, game }: { entry: ListEntry; game: List['game'] }) {
  const { card, cardId, foil } = entry
  return (
    <p className="mono flex items-center gap-1.5">
      <span className="truncate">
        {card ? [card.setCode, `#${card.collectorNumber}`, card.rarity].filter(Boolean).join(' · ') : cardId ? 'Details are being downloaded' : 'Any version'}
      </span>
      {foil && <FoilBadge game={game} />}
    </p>
  )
}

function OwnEntry({ list, entry, onOpen }: { list: List; entry: ListEntry; onOpen: () => void }) {
  const [quantity, change] = useChange(entry.quantity)
  const { foil, cardId, cardName } = entry
  const owned = entry.ownedPrinting ?? entry.owned
  const [status, color] =
    list.type === 'TRADE' && quantity > owned
      ? [owned > 0 ? `Own only ${owned}` : 'Not owned', 'text-gold']
      : owned > 0
        ? [`Own ${owned}`, 'text-emerald']
        : ['Not owned', 'text-muted']
  return (
    <CardRow
      game={list.game}
      name={cardName}
      imageUrl={entry.imageUrl}
      onOpen={onOpen}
      details={
        <>
          <Printing entry={entry} game={list.game} />
          <p className="flex items-baseline gap-2">
            <Price price={entry.price} />
            <span className={`truncate text-xs ${color}`}>{status}</span>
          </p>
        </>
      }
    >
      <Stepper
        value={quantity}
        of={`${cardName} on ${list.name}`}
        color={LIST_TYPES[list.type].accent}
        onStep={(delta) => change(quantity + delta, () => changeList(list.id, { foil, cardId, cardName, delta }))}
      />
    </CardRow>
  )
}

function TheirEntry(props: { list: List; entry: ListEntry; onOpen: () => void; signedIn: boolean }) {
  const { list, entry } = props
  const match = matching(list, entry)
  const accent = LIST_TYPES[list.type === 'TRADE' ? 'WANT' : 'TRADE'].accent
  return (
    <CardRow
      game={list.game}
      name={entry.cardName}
      imageUrl={entry.imageUrl}
      onOpen={props.onOpen}
      accent={match > 0 ? accent : undefined}
      details={
        <>
          <Printing entry={entry} game={list.game} />
          <p className="flex items-baseline gap-2">
            <Price price={entry.price} />
            {props.signedIn &&
              (match > 0 ? (
                <span className="truncate text-xs font-semibold" style={{ color: accent }}>
                  On your {list.type === 'TRADE' ? 'want' : 'trade'} lists ({match})
                </span>
              ) : (
                <span
                  className={`truncate text-xs ${entry.owned > 0 && list.type === 'WANT' ? 'text-gold' : 'text-muted'}`}
                >
                  {entry.owned > 0 ? `You own ${entry.owned}` : 'Not in your collection'}
                </span>
              ))}
          </p>
        </>
      }
    >
      <span className="font-mono text-sm font-semibold">{entry.quantity}x</span>
    </CardRow>
  )
}

/** Shown in place of a list that cannot be. */
export function ListMessage(props: { title: string; children: ReactNode; signIn?: string }) {
  return (
    <main className="enter mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10 text-center">
      <h1 className="text-xl font-semibold">{props.title}</h1>
      <p className="mt-2 text-dim">{props.children}</p>
      <div className="mt-6 grid gap-2">
        {props.signIn && (
          <Link href={props.signIn} className={actionButton(true)}>
            Sign in
          </Link>
        )}
        <Link href="/app" className={actionButton()}>
          Go to TCG Collection
        </Link>
      </div>
    </main>
  )
}
