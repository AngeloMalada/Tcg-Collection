'use client'

import { SignOutButton, useClerk, useSession, useUser } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useOptimistic, useTransition } from 'react'
import { saveSetting } from '@/lib/settings'
import { AccountPicture } from './account-picture'
import { useTheme } from './chrome'
import { Switch } from './controls'
import { crossfade } from './motion'

export function Settings({ username, unique }: { username: string; unique: boolean }) {
  const router = useRouter()
  const [theme, setTheme] = useTheme()
  const [shownUnique, setShownUnique] = useOptimistic(unique)
  const [, startTransition] = useTransition()
  const { openUserProfile } = useClerk()
  useRename(username)
  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <Section title="Account">
        <AccountDetails username={username} />
        <p className="mt-3 text-sm text-muted">
          Changes are saved to your account right away. Sign in with it in the Android app to have the same collection there.
        </p>
        <div className="mt-1 -mb-2 flex gap-5">
          <button className="h-10 text-sm font-medium" onClick={() => openUserProfile()}>
            Manage account
          </button>
          <SignOutButton redirectUrl="/app/login">
            <button className="h-10 text-sm font-medium">Sign out</button>
          </SignOutButton>
        </div>
      </Section>
      <Section title="Cards">
        <Switch
          label="Unique cards only"
          description="Condense every version of a card in a set (alternate art, showcase, borderless, foil-only printings…) into one entry showing the base printing. Owned counts from all versions are added together, and set progress counts each card once."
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
      <Section title="Appearance">
        <Switch
          label="Light mode"
          description="Use the light colour theme."
          checked={theme === 'light'}
          onChange={(on) => crossfade(() => setTheme(on ? 'light' : 'dark'))}
        />
      </Section>
    </div>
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
