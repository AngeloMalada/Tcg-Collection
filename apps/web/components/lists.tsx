'use client'

import { useRouter } from 'next/navigation'
import { useDeferredValue, useEffect, useState } from 'react'
import { changeList } from '@/lib/actions'
import { STAY } from '@/lib/android'
import { GAMES, type GameSlug } from '@/lib/games'
import { search } from '@/lib/search'
import { encodeLink, formatText, readList, type SharedLine, toHash } from '@/lib/shared-list'
import type { ListEntry, ListType } from '@/lib/types'
import { AddCard } from './add-card'
import { CardRow, rowGrid } from './card-row'
import { CardSheet } from './card-sheet'
import { ActionLabel, actionButton, EmptyMessage, FoilBadge, LIST_TYPES, LISTS, Menu, SearchBar, Stepper } from './controls'
import { Dialog } from './dialog'
import { toast } from './toast'
import { useChange } from './use-change'
import { useGrowing, useRemembered } from './use-remembered'

const toLine = (e: ListEntry): SharedLine => ({
  quantity: e.quantity,
  name: e.cardName,
  setCode: e.card?.setCode ?? null,
  collectorNumber: e.card?.collectorNumber ?? null,
  foil: e.foil,
})
const countCards = (entries: ListEntry[]) => entries.reduce((sum, e) => sum + e.quantity, 0)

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

export function Lists({ slug, entries }: { slug: GameSlug; entries: ListEntry[] }) {
  const { game, name: gameName } = GAMES[slug]
  const [listType, setListType] = useRemembered<ListType>('listType', 'WANT')
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'add' | 'friend'>()
  const [openId, setOpenId] = useState<string>()
  const [link, setLink] = useState('')

  const list = entries.filter((e) => e.listType === listType)
  const wanted = useDeferredValue(query)
  const found = search(list, wanted, (e) => [e.cardName, e.card?.setCode ?? '', e.card?.setName ?? ''])
  const [visible, end] = useGrowing(found, `lists:${slug}`, `${listType}|${wanted}`)
  const open = list.find((e) => e.card?.id === openId)?.card
  const listName = LISTS[listType].name.toLowerCase()

  // Ready before it is needed: browsers only allow sharing right after a click.
  useEffect(() => {
    let current = true
    const lines = entries.filter((e) => e.listType === listType).map(toLine)
    encodeLink(listType, game, lines).then((encoded) => current && setLink(encoded))
    return () => {
      current = false
    }
  }, [entries, listType, game])

  const count = countCards(list)
  const shareLink = () =>
    share(
      `My ${listName} for ${gameName} (${count} card${count === 1 ? '' : 's'}):\n${link}`,
      'Link copied. Paste it in a chat with your friend.',
    )
  const shareText = () => share(formatText(listType, game, list.map(toLine)), 'List copied as text.')

  return (
    <>
      <div role="group" aria-label="List" className="grid grid-cols-2 gap-2">
        {LIST_TYPES.map((type) => {
          const { name, accent } = LISTS[type]
          const selected = type === listType
          return (
            <button
              key={type}
              type="button"
              aria-pressed={selected}
              onClick={() => setListType(type)}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm ${selected ? 'bg-raised font-semibold' : 'border-border bg-surface text-dim'}`}
              style={selected ? { borderColor: `color-mix(in srgb, ${accent} 70%, transparent)` } : undefined}
            >
              {name}
              <span className="font-mono text-xs" style={{ color: accent }}>
                {countCards(entries.filter((e) => e.listType === type))}
              </span>
            </button>
          )
        })}
      </div>
      <div className="my-2.5 grid grid-cols-3 gap-2">
        <button type="button" className={actionButton(true)} onClick={() => setDialog('add')}>
          <ActionLabel icon="add">Add card</ActionLabel>
        </button>
        <Menu
          label="Share"
          disabled={list.length === 0}
          className={actionButton()}
          items={[
            { key: 'link', label: 'Share link', onSelect: shareLink },
            { key: 'text', label: 'Share as text', onSelect: shareText },
          ]}
        >
          <ActionLabel icon="share">Share</ActionLabel>
        </Menu>
        <button type="button" className={actionButton()} onClick={() => setDialog('friend')}>
          <ActionLabel icon="lists">Friend’s</ActionLabel>
        </button>
      </div>
      <SearchBar value={query} onChange={setQuery} placeholder={`Search your ${listName}...`} />

      {list.length === 0 ? (
        <EmptyMessage title={`Your ${listName} is empty`}>
          {listType === 'WANT'
            ? 'Use Add card to search for any card you’re looking for, in any version or a specific printing.'
            : 'Use Add card, or open a card in your collection and press + next to Trade, to offer it to friends.'}
        </EmptyMessage>
      ) : found.length === 0 ? (
        <EmptyMessage title="No matching cards">Nothing on this list matches “{wanted.trim()}”.</EmptyMessage>
      ) : (
        <ul className={rowGrid}>
          {visible.map((entry) => (
            <Entry
              key={`${entry.listType}|${entry.entryKey}|${entry.foil}`}
              entry={entry}
              onOpen={entry.card ? () => setOpenId(entry.card!.id) : undefined}
            />
          ))}
        </ul>
      )}
      <div ref={end} />
      {open && <CardSheet card={open} onClose={() => setOpenId(undefined)} />}
      {dialog === 'add' && <AddCard slug={slug} listType={listType} onClose={() => setDialog(undefined)} />}
      {dialog === 'friend' && <OpenFriendsList onClose={() => setDialog(undefined)} />}
    </>
  )
}

function Entry({ entry, onOpen }: { entry: ListEntry; onOpen?: () => void }) {
  const [quantity, change] = useChange(entry.quantity)
  const { listType, foil, cardId, cardName, game, card, owned } = entry
  const [status, color] =
    listType === 'TRADE' && quantity > owned
      ? [`Own ${owned} · listing more than you own`, 'text-gold']
      : owned > 0
        ? [cardId ? `Own ${owned}` : `Own ${owned} (all versions)`, 'text-emerald']
        : ['Not owned', 'text-muted']
  return (
    <CardRow
      game={game}
      name={cardName}
      imageUrl={entry.imageUrl}
      onOpen={onOpen}
      details={
        <>
          <p className="mono flex items-center gap-1.5">
            <span className="truncate">
              {card ? `${card.setCode} · #${card.collectorNumber}` : cardId ? 'Details are being downloaded' : 'Any version'}
            </span>
            {foil && <FoilBadge game={game} />}
          </p>
          <p className={`truncate text-xs ${color}`}>{status}</p>
        </>
      }
    >
      <Stepper
        value={quantity}
        of={`${cardName} on your ${LISTS[listType].name.toLowerCase()}`}
        color={LISTS[listType].accent}
        onStep={(delta) => change(quantity + delta, () => changeList({ listType, foil, cardId, cardName, game, delta }))}
      />
    </CardRow>
  )
}

/** Takes a link or a list as text and opens it on the friend's list screen. */
function OpenFriendsList({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [count, setCount] = useState(0)
  useEffect(() => {
    let current = true
    readList(text).then((list) => current && setCount(list.lines.length))
    return () => {
      current = false
    }
  }, [text])
  const paste = () =>
    navigator.clipboard.readText().then(setText, () => toast('Your browser did not allow that. Paste into the box instead.'))
  return (
    <Dialog title="Open a friend's list" onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          router.push(`/list#${await toHash(text)}${STAY}`)
        }}
      >
        <p className="text-sm text-dim">
          Paste the link or the list your friend sent to see which of their cards you want, and which of yours they do.
        </p>
        <label className="field-label">
          Link or list
          <textarea
            className="field h-32 py-2"
            autoFocus
            placeholder={'https://…/list#r=…\nor 2x Lightning Bolt'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {text.trim() && count === 0 && (
          <p className="text-sm text-muted">No cards found. Paste the whole link, or one card per line like “2x Sol Ring”.</p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={actionButton()} onClick={paste}>
            Paste
          </button>
          <button className={actionButton(true)} disabled={count === 0}>
            {count > 0 ? `Open ${count} card${count === 1 ? '' : 's'}` : 'Open'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
