'use client'

import { useClerk, useSession, useUser } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useOptimistic, useState, useTransition } from 'react'
import type { GameSlug } from '@/lib/games'
import { saveSetting } from '@/lib/settings'
import { stopNotifications } from '@/lib/push'
import type { AlertSettings, ProfileSettings } from '@/lib/types'
import { AccountPicture } from './account-picture'
import { AlertSettingsForm } from './alert-settings'
import { DeviceNotifications } from './device-notifications'
import { useTheme } from './chrome'
import { actionButton, Switch } from './controls'
import { InstallHint } from './install-hint'
import { crossfade } from './motion'
import { ProfileForm } from './profile'
import { Transfer } from './transfer'

export function Settings(props: { slug: GameSlug; username: string; unique: boolean; alerts: AlertSettings; profile: ProfileSettings }) {
  const { slug, username, unique, alerts } = props
  const router = useRouter()
  const [theme, setTheme] = useTheme()
  const [shownUnique, setShownUnique] = useOptimistic(unique)
  const [, startTransition] = useTransition()
  const { openUserProfile, signOut } = useClerk()
  useRename(username)
  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <InstallHint />
      <Section title="Account">
        <AccountDetails username={username} />
        <p className="mt-3 text-sm text-muted">
          Changes are saved to your account right away. Sign in with it in the Android app to have the same collection there.
        </p>
        <div className="mt-1 -mb-2 flex gap-5">
          <button className="h-10 text-sm font-medium" onClick={() => openUserProfile()}>
            Manage account
          </button>
          <button
            className="h-10 text-sm font-medium"
            onClick={async () => {
              await stopNotifications().catch(console.error)
              await signOut({ redirectUrl: '/app/login' })
            }}
          >
            Sign out
          </button>
        </div>
      </Section>
      <div id="public-page" className="scroll-mt-20">
        <Section title="Public page">
          <ProfileForm key={props.profile.about} profile={props.profile} />
        </Section>
      </div>
      <Section title="Cards">
        <Switch
          label="Unique cards only"
          description="Condense every version of a card in a set (rarities, alternate art, showcase, borderless, foil-only printings…) into one entry showing the base printing. Owned counts from all versions are added together, and set progress counts each card once."
          checked={shownUnique}
          onChange={(on) =>
            startTransition(() => {
              setShownUnique(on)
              saveSetting('unique', on ? 'true' : 'false')
              router.refresh()
            })
          }
        />
      </Section>
      <Section title="Notifications">
        <DeviceNotifications key={alerts.collection !== null || alerts.wants !== null ? 'on' : 'off'} />
      </Section>
      <Section title="Price alerts">
        <AlertSettingsForm alerts={alerts} />
      </Section>
      <Section title="Export and import">
        <Transfer slug={slug} />
      </Section>
      <Section title="Appearance">
        <Switch
          label="Light mode"
          description="Use the light colour theme."
          checked={theme === 'light'}
          onChange={(on) => crossfade(() => setTheme(on ? 'light' : 'dark'))}
        />
      </Section>
      <DeleteAccount />
    </div>
  )
}

function DeleteAccount() {
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, startDeleting] = useTransition()

  const remove = () =>
    startDeleting(async () => {
      setProblem('')
      const res = await fetch('/app/account', { method: 'DELETE' }).catch(() => null)
      if (res?.ok) {
        // Not a link within the app: nothing of the account may stay in memory.
        window.location.replace('/')
        await new Promise(() => {})
      }
      setProblem((await res?.json().catch(() => null))?.error ?? 'Could not reach the server. Please try again.')
    })

  if (!confirming) {
    return (
      <button className="h-10 justify-self-start pl-1 text-sm text-danger" onClick={() => setConfirming(true)}>
        Delete account…
      </button>
    )
  }
  return (
    <Section title="Delete account">
      <p className="text-sm">
        This deletes your account with your whole collection, your lists, decks, binders, trades, favourites, alerts and value history, on every
        device you are signed in on. It cannot be undone.
      </p>
      {problem && <p className="mt-2 text-sm text-danger" role="alert">{problem}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className={actionButton()} disabled={busy} onClick={() => setConfirming(false)}>
          Keep it
        </button>
        <button className={`text-danger ${actionButton()}`} disabled={busy} onClick={remove}>
          {busy ? 'Deleting…' : 'Delete everything'}
        </button>
      </div>
    </Section>
  )
}

function AccountDetails({ username }: { username: string }) {
  const { user } = useUser()
  const providers = user?.verifiedExternalAccounts.map(({ provider }) => provider[0]!.toUpperCase() + provider.slice(1))
  const details = [
    ['Email', user?.primaryEmailAddress?.emailAddress],
    ['Signs in with', providers && [...new Set(providers)].join(', ')],
    ['Member since', user?.createdAt?.toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })],
  ].filter(([, value]) => !user || value)
  return (
    <>
      <div className="flex items-center gap-3">
        <AccountPicture className="size-14" />
        <p className="min-w-0 truncate text-lg font-semibold">{username}</p>
      </div>
      <dl className="mt-3 grid gap-1.5 text-sm">
        {details.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 text-right break-words">{value ?? '…'}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

/** Shows a username changed in Clerk's account window. The API reads it from the session token, so that has to be new. */
function useRename(shown: string) {
  const router = useRouter()
  const { session } = useSession()
  const current = useUser().user?.username?.toLowerCase()
  useEffect(() => {
    if (!session || !current || current === shown) return
    session.getToken({ skipCache: true }).then(() => router.refresh(), console.error)
  }, [session, current, shown, router])
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mono mb-1.5 pl-1 uppercase">{title}</h2>
      <div className="panel px-3.5 py-3">{children}</div>
    </section>
  )
}
