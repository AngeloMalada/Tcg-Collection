import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Icon } from '@/components/icons'
import { latestApk } from '@/lib/release'

export const metadata: Metadata = {
  description:
    'Track your Yu-Gi-Oh! and Magic: The Gathering cards, see what they cost and trade with friends. On the web and on Android.',
}

const button = 'flex h-12 items-center justify-center gap-2 rounded-lg px-5 font-medium whitespace-nowrap press'

export default async function LandingPage() {
  const apk = await latestApk()
  const about = [apk.version && `Version ${apk.version}`, apk.megabytes && `${apk.megabytes} MB`, 'Android 7 or newer']
  const download = (
    <a href={apk.url} className={`${button} border border-border bg-surface`}>
      <Icon name="download" className="size-5" />
      Download for Android
    </a>
  )

  return (
    <div className="overflow-x-clip [--accent:var(--gold)]">
      <header className="page flex h-16 items-center justify-between">
        <span className="flex items-center gap-2.5 font-semibold">
          <img src="/icon.svg" alt="" width={32} height={32} />
          TCG Collection
        </span>
        <Link href="/app" className="flex h-11 items-center text-sm font-medium text-dim hover:text-ink">
          Open web app
        </Link>
      </header>

      <main>
        <section className="page grid items-center gap-12 pt-8 pb-16 md:grid-cols-[1.1fr_1fr] md:pt-14 md:pb-24">
          <div className="enter [--rise:1.5rem] [animation-duration:0.5s]">
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              Every card you own, and what it’s worth
            </h1>
            <p className="mt-5 max-w-md text-lg text-pretty text-dim">
              Keep track of your Yu-Gi-Oh! and Magic: The Gathering cards, check prices with your camera, and find
              trades with friends.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link href="/app" className={`${button} bg-ink text-bg`}>
                Open web app
              </Link>
              {download}
            </div>
            <p className="mono mt-4">{about.filter(Boolean).join(' · ')}</p>
          </div>
          <div className="enter flex justify-center [--rise:3rem] [animation-delay:0.12s] [animation-duration:0.6s] md:justify-end">
            <Phone src="/landing/collection.webp" alt="A collection of cards with the price of each one" />
          </div>
        </section>

        <section className="border-y border-border bg-surface">
          <div className="reveal page grid items-center gap-10 py-16 md:grid-cols-2 md:py-20">
            <Text title="Scan the code, see the price">
              Point your camera at the small code printed on a card. It opens on Cardmarket in exactly that version. The
              picture never leaves your device.
            </Text>
            <div className="flex flex-col items-center gap-4" aria-hidden="true">
              <div className="relative px-9 py-6 font-mono text-2xl font-medium tracking-wide sm:text-3xl">
                {['top-0 left-0 border-t-3 border-l-3', 'top-0 right-0 border-t-3 border-r-3',
                  'bottom-0 left-0 border-b-3 border-l-3', 'right-0 bottom-0 border-r-3 border-b-3'].map((corner) => (
                  <span key={corner} className={`absolute size-5 border-accent ${corner}`} />
                ))}
                <span className="sweep absolute inset-x-3 top-1/2 h-0.5 rounded-full bg-accent/80" />
                RA02-EN023
              </div>
              <Icon name="down" className="size-6 text-muted" />
              <div className="flex items-center gap-3 rounded-lg border border-border bg-bg px-5 py-3">
                <span>
                  <span className="block font-medium">Guardian Chimera</span>
                  <span className="mono">Rarity Collection II</span>
                </span>
                <Icon name="open" className="ml-4 size-[18px] text-dim" />
              </div>
            </div>
          </div>
        </section>

        <section className="page grid items-center gap-12 py-16 md:grid-cols-2 md:py-24">
          <div className="reveal flex justify-center max-md:order-2 md:justify-start">
            <Phone src="/landing/list.webp" alt="Someone’s trade list, with the cards you want at the top" />
          </div>
          <Text title="See what you can trade">
            Make lists of cards you want or want to trade, and share them with a link. When you open someone else’s
            list, the cards that match yours come first.
          </Text>
        </section>

        <section className="border-t border-border bg-surface">
          <div className="reveal page py-16 md:py-20">
            <h2 className="text-3xl font-semibold tracking-tight">One collection, two ways to use it</h2>
            <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-12">
              <div className="flex flex-col items-start">
                <h3 className="text-lg font-semibold">On the web</h3>
                <p className="mt-2 mb-5 text-dim">
                  Works in any browser, on a computer, iPhone or Android phone. Create an account and start adding
                  cards.
                </p>
                <Link href="/app" className={`${button} mt-auto bg-ink text-bg max-sm:w-full`}>
                  Open web app
                </Link>
              </div>
              <div className="flex flex-col items-start">
                <h3 className="text-lg font-semibold">On Android</h3>
                <p className="mt-2 mb-5 text-dim">
                  Your collection also works offline, with or without an account. The app is not on Google Play, so
                  Android asks you to allow installing it from your browser. It tells you when there is an update.
                </p>
                <div className="mt-auto max-sm:w-full">{download}</div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="page py-10 text-sm text-muted">
        TCG Collection is not affiliated with Konami, Wizards of the Coast or Cardmarket.
      </footer>
    </div>
  )
}

function Text({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-3xl font-semibold tracking-tight text-balance">{title}</h2>
      <p className="mt-4 max-w-md text-lg text-pretty text-dim">{children}</p>
    </div>
  )
}

/** A screenshot of the app, 390 by 780 at twice the size. */
function Phone({ src, alt }: { src: string; alt: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={780}
      height={1560}
      className="h-auto w-[270px] rounded-[2.25rem] border-[7px] border-[#26262b] bg-[#09090b] lg:w-[300px]"
    />
  )
}
