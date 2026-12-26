'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { addFriend, saveProfile } from '@/lib/actions'
import type { GameSlug } from '@/lib/games'
import type { ListSummary, Profile, ProfileSettings } from '@/lib/types'
import { ActionLabel, actionButton, EmptyMessage, Switch } from './controls'
import { DeckRows } from './decks'
import { ListRows } from './lists'
import { share } from './share'
import { toast } from './toast'
import { save } from './use-change'

const profileHref = (name: string) => `/people/${encodeURIComponent(name)}`

/** The page people share: what they trade and want, and their decks. */
export function ProfileView({ slug, profile }: { slug: GameSlug; profile: Profile }) {
  const { username, about, lists, decks, mine, signedIn } = profile
  const [busy, startSaving] = useTransition()
  const section = (title: string, of: ListSummary[]) =>
    of.length > 0 && (
      <section className="mt-6">
        <h2 className="text-lg font-semibold">{title}</h2>
        <ListRows lists={of} detail={(list) => `by ${list.owner}`} badge />
      </section>
    )
  const ofType = (type: ListSummary['type']) => lists.filter((l) => l.type === type)
  return (
    <main className="enter page pt-6 pb-28">
      <div className="flex items-start gap-4">
        <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-2xl font-semibold text-on-primary uppercase">
          {username[0]}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold">{username}</h1>
          {about && <p className="mt-0.5 text-sm whitespace-pre-line text-dim">{about}</p>}
        </div>
      </div>
      {mine && !profile.public && <p className="panel mt-4 px-3.5 py-3 text-sm text-gold">Only you can see this page. Turn it on in the settings.</p>}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:max-w-md">
        {mine ? (
          <Link href={`/app/${slug}/settings#public-page`} className={actionButton()}>
            <ActionLabel icon="settings">Edit</ActionLabel>
          </Link>
        ) : signedIn ? (
          <button
            type="button"
            className={actionButton(true)}
            disabled={busy}
            onClick={() => startSaving(async () => void ((await save(addFriend(username))) && toast(`Asked ${username} to be friends.`)))}
          >
            <ActionLabel icon="person">Add friend</ActionLabel>
          </button>
        ) : (
          <Link href={`/app/login?next=${encodeURIComponent(profileHref(username))}`} className={actionButton(true)}>
            Sign in to trade
          </Link>
        )}
        <button
          type="button"
          className={actionButton()}
          onClick={() => share(`${location.origin}${profileHref(username)}`, 'Link copied.')}
        >
          <ActionLabel icon="share">Share</ActionLabel>
        </button>
      </div>
      {lists.length + decks.length === 0 && (
        <EmptyMessage title="Nothing public yet">{mine ? 'Lists and decks that you make public show up here.' : `${username} has no public lists or decks.`}</EmptyMessage>
      )}
      {section('For trade', ofType('TRADE'))}
      {section('Wants', ofType('WANT'))}
      {section('Other lists', ofType('OTHER'))}
      {decks.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Decks</h2>
          <DeckRows decks={decks} detail={(deck) => `by ${deck.owner}`} badge />
        </section>
      )}
    </main>
  )
}

/** In the settings: whether the user has such a page, and what it says. */
export function ProfileForm({ profile }: { profile: ProfileSettings }) {
  const [about, setAbout] = useState(profile.about)
  const [busy, startSaving] = useTransition()
  const change = (settings: { public: boolean; about: string }, done: string) =>
    startSaving(async () => void ((await save(saveProfile(settings))) && toast(done)))
  return (
    <div className="grid gap-3">
      <Switch
        label="Public page"
        description="Shows your username, your public lists and your public decks to everyone with the link. Nothing else of your collection is on it."
        checked={profile.public}
        onChange={(on) => change({ public: on, about }, on ? 'Your page is public.' : 'Your page is off.')}
      />
      <label className="field-label">
        About you
        <textarea rows={2} maxLength={300} className="field h-auto py-2" placeholder="Where you trade, and what you play" value={about} onChange={(e) => setAbout(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={actionButton()} disabled={busy || about.trim() === profile.about} onClick={() => change({ public: profile.public, about }, 'Saved.')}>
          Save text
        </button>
        <Link href={profileHref(profile.username)} className={actionButton()}>
          Open my page
        </Link>
      </div>
    </div>
  )
}
