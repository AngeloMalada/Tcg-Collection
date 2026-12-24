import { GameSelector, NavBar, ThemeToggle } from '@/components/chrome'
import { gameFrom } from '@/lib/api'

/** The screens reached from the bar at the bottom. */
export default async function TabsLayout({ children, params }: LayoutProps<'/app/[game]'>) {
  const { slug } = await gameFrom(params)
  return (
    <>
      <header className="sticky top-0 z-20 bg-bg">
        <div className="page flex items-center justify-between py-2.5">
          <GameSelector slug={slug} />
          <ThemeToggle />
        </div>
      </header>
      <main className="page pb-28">{children}</main>
      <NavBar slug={slug} />
    </>
  )
}
