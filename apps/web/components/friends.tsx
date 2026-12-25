'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { addFriend, findPeople, removeFriend } from '@/lib/actions'
import type { GameSlug } from '@/lib/games'
import type { Friends as FriendLists } from '@/lib/types'
import { actionButton, EmptyMessage, SearchBar, Spinner } from './controls'
import { Icon } from './icons'
import { toast } from './toast'
import { save } from './use-change'
import { usePeople } from './use-search'

/** Switches between the two halves of the Lists tab. [requests] is how many people wait for an answer. */
export function ListsOrFriends({ slug, open, requests }: { slug: GameSlug; open: 'lists' | 'friends'; requests: number }) {
  return (
    <nav aria-label="Lists or friends" className="mb-4 flex gap-1 rounded-lg border border-border bg-surface p-1">
      {(['lists', 'friends'] as const).map((key) => (
        <Link
          key={key}
          href={`/app/${slug}/${key}`}
          aria-current={key === open ? 'page' : undefined}
          className="press flex h-9 flex-1 items-center justify-center gap-2 rounded-md text-sm text-dim aria-[current]:bg-raised aria-[current]:font-semibold aria-[current]:text-ink"
        >
          {key === 'lists' ? 'Lists' : 'Friends'}
          {key === 'friends' && requests > 0 && (
            <span className="rounded-full bg-accent px-1.5 text-xs font-semibold text-[light-dark(#fff,#09090b)]">
              {requests}
              <span className="sr-only"> waiting for your answer</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  )
}

export const friendHref = (slug: GameSlug, name: string) => `/app/${slug}/friends/${encodeURIComponent(name)}`

/** The user's friends, requests in both directions, and a search for more. */
export function Friends({ slug, friends, received, sent }: { slug: GameSlug } & FriendLists) {
  const [query, setQuery] = useState('')
  const [busy, start] = useTransition()
  const { found, wanted } = usePeople(query, findPeople)

  const add = (name: string) =>
    start(async () => {
      if (await save(addFriend(name))) toast(received.includes(name) ? `You and ${name} are friends now.` : `${name} can now accept your request.`)
    })
  const remove = (name: string) => start(async () => void (await save(removeFriend(name))))
  const button = (label: string, name: string, onClick: (name: string) => void, primary = false) => (
    <button
      type="button"
      disabled={busy}
      aria-label={`${label}: ${name}`}
      className={`relative z-1 press h-9 rounded-lg px-3 text-sm font-medium ${primary ? 'bg-ink text-bg' : 'border border-border bg-raised'}`}
      onClick={() => onClick(name)}
    >
      {label}
    </button>
  )

  return (
    <>
      <SearchBar value={query} onChange={setQuery} placeholder="Add a friend by username..." />
      {wanted && (
        <div className="mt-2">
          {found === undefined ? (
            <Spinner />
          ) : !found?.length ? (
            <p className="py-2 text-sm text-muted">
              {found === null ? 'People could not be loaded. Please try again.' : `Nobody is called “${wanted}”.`}
            </p>
          ) : (
            <People names={found}>
              {(name) =>
                friends.includes(name) ? (
                  <span className="text-sm text-muted">Friend</span>
                ) : sent.includes(name) ? (
                  <span className="text-sm text-muted">Asked</span>
                ) : (
                  button(received.includes(name) ? 'Accept' : 'Add', name, add, true)
                )
              }
            </People>
          )}
        </div>
      )}

      {received.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Want to be your friend</h2>
          <People names={received}>
            {(name) => (
              <>
                {button('Decline', name, remove)}
                {button('Accept', name, add, true)}
              </>
            )}
          </People>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Your friends</h2>
        {friends.length === 0 ? (
          <EmptyMessage title="No friends yet">
            Search for someone’s username above. Once they accept, you see each other’s public lists and which cards you could trade.
          </EmptyMessage>
        ) : (
          <People names={friends} href={(name) => friendHref(slug, name)}>
            {() => <Icon name="down" className="size-5 -rotate-90 text-muted" />}
          </People>
        )}
      </section>

      {sent.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Waiting for an answer</h2>
          <People names={sent}>{(name) => button('Take back', name, remove)}</People>
        </section>
      )}
    </>
  )
}

function People(props: { names: string[]; href?: (name: string) => string; children: (name: string) => React.ReactNode }) {
  return (
    <ul className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
      {props.names.map((name) => (
        <li key={name} className={`panel relative flex min-h-14 items-center gap-2 px-3.5 py-2 ${props.href ? 'transition-colors hover:border-muted' : ''}`}>
          <Icon name="person" className="size-5 shrink-0 text-muted" />
          {props.href ? (
            <Link href={props.href(name)} className="min-w-0 flex-1 truncate text-sm font-medium after:absolute after:inset-0 after:rounded-lg">
              {name}
            </Link>
          ) : (
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
          )}
          {props.children(name)}
        </li>
      ))}
    </ul>
  )
}

/** Ends the friendship, after a second look. */
export function RemoveFriend({ slug, name }: { slug: GameSlug; name: string }) {
  const [asking, setAsking] = useState(false)
  const [busy, start] = useTransition()
  if (!asking) {
    return (
      <button type="button" className="mt-8 h-10 w-full text-sm text-danger" onClick={() => setAsking(true)}>
        Remove friend…
      </button>
    )
  }
  return (
    <div className="mt-8 grid gap-2">
      <p className="text-sm">Remove {name} from your friends? You both keep your cards and lists.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={actionButton()} onClick={() => setAsking(false)}>
          Keep
        </button>
        <button
          type="button"
          disabled={busy}
          className={`text-danger ${actionButton()}`}
          onClick={() => start(async () => void (await save(removeFriend(name, slug))))}
        >
          Remove
        </button>
      </div>
    </div>
  )
}
