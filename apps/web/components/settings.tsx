'use client'

import { SignOutButton } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'
import { type ReactNode, useOptimistic, useTransition } from 'react'
import { saveSetting } from '@/lib/settings'
import { useTheme } from './chrome'
import { Switch } from './controls'
import { crossfade } from './motion'

export function Settings({ username, unique }: { username: string; unique: boolean }) {
  const router = useRouter()
  const [theme, setTheme] = useTheme()
  const [shownUnique, setShownUnique] = useOptimistic(unique)
  const [, startTransition] = useTransition()
  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <Section title="Account">
        <p className="text-sm font-medium">{username}</p>
        <p className="mt-0.5 text-sm text-muted">
          Changes are saved to your account right away. Sign in with it in the Android app to have the same collection there.
        </p>
        <SignOutButton redirectUrl="/app/login">
          <button className="mt-1 -mb-2 h-10 text-sm font-medium">Sign out</button>
        </SignOutButton>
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mono mb-1.5 pl-1 uppercase">{title}</h2>
      <div className="panel px-3.5 py-3">{children}</div>
    </section>
  )
}
