import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Icon } from '@/components/icons'
import { SiteFooter, SiteHeader } from '@/components/site'
import { publicApi, read } from '@/lib/api'
import { latestApk } from '@/lib/release'

export const metadata: Metadata = {
  description:
    'Track your Yu-Gi-Oh! and Magic: The Gathering cards, follow what they are worth, build tournament decks and trade with friends. On the web and on Android.',
}

const button = 'flex h-12 items-center justify-center gap-2 rounded-lg px-5 font-medium whitespace-nowrap press'

const MORE = [
  ['search', 'Find any card', 'Search for a single card by name, and pick the version you own.'],
  ['scan', 'Add cards by scanning', 'Hold one card after the other in front of the camera to put them in your collection.'],
  ['collection', 'Whole decks at once', 'Add a structure deck or Commander precon with all its cards in one go, or type in a deck of your own.'],
  ['sell', 'Prices everywhere', 'Cardmarket prices, renewed daily, next to the cards in your collection and lists.'],
  ['bell', 'Price alerts', 'Get a notification when a card you have or want becomes cheaper or dearer by the percentage you choose.'],
  ['value', 'Price history', 'See for every card how its price moved since you started following it.'],
  ['sell', 'Profit and loss', 'Enter what you paid for a card, and see what you gained or lost with it since.'],
  ['person', 'Trade with friends', 'Add friends, see their public lists and the cards you could trade, with what both sides are worth.'],
  ['chat', 'Talk it over', 'Write to your friends in the app, and send them a trade you put together.'],
  ['lists', 'Public or private', 'Show a list to everyone, share it with the people you choose, or keep it to yourself.'],
  ['sort', 'Your order', 'Sort by price, rarity, set or name, and keep favourites on top.'],
  ['download', 'Your cards, your file', 'Export your collection as a spreadsheet, and import the one you kept in another app.'],
  ['share', 'Lists as text', 'Copy a list as plain text to paste it into a chat or a shop’s order form.'],
] as const

export default async function LandingPage() {
  const [apk, magicFormats] = await Promise.all([
    latestApk(),
    // None until the server has a key for them. The page does not wait long to find out.
    read(
      publicApi.catalog.meta.formats.$get(undefined, { init: { next: { revalidate: 600 }, signal: AbortSignal.timeout(3000) } }),
    ).then((r) => r.formats, () => []),
  ])
  const about = [apk.version && `Version ${apk.version}`, apk.megabytes && `${apk.megabytes} MB`, 'Android 7 or newer']
  const download = (
    <a href={apk.url} className={`${button} border border-border bg-surface`}>
      <Icon name="download" className="size-5" />
      Download for Android
    </a>
  )

  return (
    <div className="overflow-x-clip">
      <SiteHeader />

      <main>
        <section className="page grid items-center gap-12 pt-8 pb-16 md:grid-cols-[1.1fr_1fr] md:pt-14 md:pb-24">
          <div className="enter [--rise:1.5rem] [animation-duration:0.5s]">
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              Every card you own, and what it’s worth
            </h1>
            <p className="mt-5 max-w-md text-lg text-pretty text-dim">
              Keep track of your Yu-Gi-Oh! and Magic: The Gathering cards, follow their value, check prices with your
              camera, and find trades with friends.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="/app" className={`${button} bg-primary text-on-primary`}>
                Open web app
              </a>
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

        <Showcase
          image={<Phone src="/landing/versions.webp" alt="One card in several rarities, each with its own number of copies" />}
          title="Every set, every version"
        >
          Browse the sets of both games and see how much of each one you have. A Secret Rare and a Starlight Rare of the
          same card count separately, each at its own price. Promos and special editions are part of the set too.
        </Showcase>

        <div className="border-y border-border bg-surface">
          <Showcase
            flipped
            image={<Phone src="/landing/value.webp" alt="The value of a collection over a month, as a chart" />}
            title="Watch your collection’s value"
          >
            See what all your cards are worth and how that changes over a week, a month or longer. Find out which cards
            rose and fell the most, and which ones are worth the most.
          </Showcase>
        </div>

        <Showcase
          image={<Phone src="/landing/meta.webp" alt="A tournament deck, with how many of its cards you own" />}
          title="Build the decks that win"
        >
          Browse the {magicFormats.length > 0 ? 'Yu-Gi-Oh! and Magic decks that do best in tournaments, Commander included,' : 'Yu-Gi-Oh! decks that do best in tournaments,'}{' '}
          with full decklists. Turn one into a list of the whole deck, or of only the cards you’re missing. That list gets
          shorter as you collect them.
        </Showcase>

        <div className="border-y border-border bg-surface">
          <Showcase
            flipped
            image={<Phone src="/landing/list.webp" alt="Someone’s trade list with its total price, and the cards you want at the top" />}
            title="See what you can trade"
          >
            Make lists of cards you want or want to trade, and share them with a link. When you open someone else’s list,
            the cards that match yours come first. The total price tells you what to ask, or what to expect to pay.
          </Showcase>
        </div>

        <Showcase
          image={<Phone src="/landing/duel.webp" alt="The life points of two players facing each other across one phone" />}
          title="Put it on the table and play"
        >
          Duel mode counts life on one phone, for Yu-Gi-Oh!, standard Magic and Commander with its commander damage. Dice
          and a coin are there too. Your opponent plays a Yu-Gi-Oh! card in another language? Scan it to see the English
          one.
        </Showcase>

        <section className="border-t border-border">
          <div className="reveal page py-16 md:py-20">
            <h2 className="text-3xl font-semibold tracking-tight">And everything else a collector needs</h2>
            <dl className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {MORE.map(([icon, name, text]) => (
                <div key={name}>
                  <dt className="flex items-center gap-2.5 text-lg font-semibold">
                    <Icon name={icon} className="size-5 shrink-0 text-accent" />
                    {name}
                  </dt>
                  <dd className="mt-1.5 text-dim">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t border-border bg-surface">
          <div className="reveal page py-16 md:py-20">
            <h2 className="text-3xl font-semibold tracking-tight">One collection, two ways to use it</h2>
            <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-12">
              <div className="flex flex-col items-start">
                <h3 className="text-lg font-semibold">On the web</h3>
                <p className="mt-2 mb-5 text-dim">
                  Works in any browser, on a computer, iPhone or Android phone. Sign in with Google, Discord or Microsoft
                  and start adding cards. On an iPhone, tap the share button and “Add to Home Screen” to have it as an app.
                </p>
                <a href="/app" className={`${button} mt-auto bg-primary text-on-primary max-sm:w-full`}>
                  Open web app
                </a>
              </div>
              <div className="flex flex-col items-start">
                <h3 className="text-lg font-semibold">On Android</h3>
                <p className="mt-2 mb-5 text-dim">
                  Your collection also works offline, with or without an account. Sign in to have it on the web too. The app is not on Google Play, so
                  Android asks you to allow installing it from your browser. It tells you when there is an update.
                </p>
                <div className="mt-auto max-sm:w-full">{download}</div>
              </div>
            </div>
            <p className="mt-10 text-sm text-muted">The screenshots on this page show an example collection.</p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

/** A screenshot beside what it shows; on a phone, below it. */
function Showcase(props: { image: ReactNode; title: string; children: ReactNode; flipped?: boolean }) {
  const { flipped } = props
  return (
    <section className="page grid items-center gap-12 py-16 md:grid-cols-2 md:py-24">
      <div
        className={`reveal flex justify-center max-md:order-2 ${flipped ? 'md:order-2 md:justify-end' : 'md:justify-start'}`}
      >
        {props.image}
      </div>
      <Text title={props.title}>{props.children}</Text>
    </section>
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
      className="h-auto w-[270px] rounded-[2.25rem] border-[7px] border-[#33264f] bg-[#0d0818] lg:w-[300px]"
    />
  )
}
