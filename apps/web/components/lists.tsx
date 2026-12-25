'use client'

import Link from 'next/link'
import { useState } from 'react'
import { GAMES, type GameSlug } from '@/lib/games'
import { cards } from '@/lib/lists'
import type { ListSummary, OthersLists } from '@/lib/types'
import { ActionLabel, actionButton, EmptyMessage, GameBadge, ListBadge } from './controls'
import { ListForm } from './list-form'

/** The user's own lists for the chosen game, and those of other people for either game. */
export function Lists({ slug, own, following, shared }: { slug: GameSlug; own: ListSummary[] } & OthersLists) {
  const [creating, setCreating] = useState(false)
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Your lists</h1>
        <div>
          <button type="button" className={`px-4 ${actionButton(true)}`} onClick={() => setCreating(true)}>
            <ActionLabel icon="add">New list</ActionLabel>
          </button>
        </div>
      </div>
      {own.length === 0 ? (
        <EmptyMessage title={`No ${GAMES[slug].name} lists yet`}>
          Make as many as you like: cards you want, cards you trade, or ideas for a deck.
        </EmptyMessage>
      ) : (
        <ListRows lists={own} detail={(list) => (list.public ? 'Public' : 'Private')} />
      )}

      <h2 className="mt-8 text-lg font-semibold">Following</h2>
      {following.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Open someone’s list and press Follow to find it here again.</p>
      ) : (
        <ListRows lists={following} detail={(list) => `by ${list.owner}`} badge />
      )}

      {shared.length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-semibold">Shared with you</h2>
          <ListRows lists={shared} detail={(list) => `by ${list.owner}`} badge />
        </>
      )}
      {creating && <ListForm slug={slug} onClose={() => setCreating(false)} />}
    </>
  )
}

export function ListRows(props: { lists: ListSummary[]; detail: (list: ListSummary) => string; badge?: boolean }) {
  return (
    <ul className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
      {props.lists.map((list) => (
        <li key={list.id}>
          <Link href={`/lists/${list.id}`} className="panel flex items-center gap-3 px-3.5 py-3 transition-colors hover:border-muted">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{list.name}</span>
              <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                <ListBadge type={list.type} />
                <span className="truncate">{props.detail(list)}</span>
              </span>
            </span>
            {props.badge && <GameBadge game={list.game} />}
            <span className="font-mono text-xs text-dim">{cards(list.cards)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
