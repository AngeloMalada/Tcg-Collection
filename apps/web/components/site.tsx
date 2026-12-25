import Link from 'next/link'
import type { ReactNode } from 'react'

const REPOSITORY = 'https://github.com/AngeloMalada/Tcg-Collection'
/** Where people can also report problems. Everyone can read what is there. */
export const ISSUES = `${REPOSITORY}/issues`
const EMAIL = 'admin@kurra.agency'

export const EmailLink = () => <a href={`mailto:${EMAIL}`}>{EMAIL}</a>

export function SiteHeader() {
  return (
    <header className="page flex w-full h-16 items-center justify-between">
      <Link href="/" className="flex h-11 items-center gap-2.5 font-semibold">
        <img src="/icon.svg" alt="" width={32} height={32} />
        TCG Collection
      </Link>
      <a href="/app" className="flex h-11 items-center text-sm font-medium text-dim hover:text-ink">
        Open web app
      </a>
    </header>
  )
}

const LINKS = [
  ['App', [['Open web app', '/app'], ['Download for Android', `${REPOSITORY}/releases/latest`], ['What’s new', `${REPOSITORY}/releases`]]],
  ['Project', [['About', '/about'], ['Contact', '/contact'], ['Source code', REPOSITORY]]],
  ['Legal', [['Privacy policy', '/privacy'], ['Terms of service', '/terms'], ['License', `${REPOSITORY}/blob/main/LICENSE`]]],
] as const

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="page py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_2fr]">
          <div>
            <p className="font-semibold">TCG Collection</p>
            <p className="mt-2 max-w-xs text-sm text-dim">
              Your Yu-Gi-Oh! and Magic: The Gathering cards, on the web and on Android.
            </p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
            {LINKS.map(([title, links]) => (
              <div key={title}>
                <h2 className="text-sm font-semibold">{title}</h2>
                <ul className="mt-1.5">
                  {links.map(([name, href]) => (
                    <li key={name}>
                      <a href={href} className="inline-flex min-h-9 items-center text-sm text-dim hover:text-ink">
                        {name}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-10 grid gap-3 border-t border-border pt-6 text-xs leading-relaxed text-muted *:max-w-3xl">
          <p>
            TCG Collection is not affiliated with, or endorsed by, Konami, Wizards of the Coast or Cardmarket. Yu-Gi-Oh!
            and its cards belong to their respective owners.
          </p>
          <p>
            TCG Collection is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by
            Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.
          </p>
          <p>© 2026 Angelo Malada. All rights reserved.</p>
        </div>
      </div>
    </footer>
  )
}

/** A page of text, such as the terms. Its children are sections, paragraphs and lists. */
export function TextPage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="page w-full flex-1 pt-8 pb-20">
        <article className="enter mx-auto max-w-2xl">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">{title}</h1>
          {updated && <p className="mono mt-3">Last updated {updated}</p>}
          <div className="mt-8 grid gap-4 leading-relaxed text-dim [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_li]:mt-1.5 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:list-disc [&_ul]:pl-5">
            {children}
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  )
}
