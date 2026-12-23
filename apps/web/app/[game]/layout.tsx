import { Nav } from '@/components/nav'
import { signOut } from '@/lib/actions'
import { gameFrom } from '@/lib/api'

export default async function GameLayout({ children, params }: LayoutProps<'/[game]'>) {
  const { slug } = await gameFrom(params)
  return (
    <div style={{ '--accent': `var(--${slug})` } as React.CSSProperties}>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4">
          <Nav slug={slug} />
          <form action={signOut} className="order-2 ml-auto sm:order-3">
            <button className="h-12 text-sm text-dim hover:text-ink">Sign out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-16">{children}</main>
    </div>
  )
}
