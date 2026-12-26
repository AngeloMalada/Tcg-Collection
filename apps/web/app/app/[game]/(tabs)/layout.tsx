import { DuelLink, GameSelector, HomeLink, NotificationsLink, SettingsLink } from '@/components/chrome'
import { TourButton } from '@/components/tour'
import { gameFrom, setting } from '@/lib/api'

/** The screens opened by the bar at the bottom. */
export default async function TabsLayout({ children, params }: LayoutProps<'/app/[game]'>) {
  const { slug } = await gameFrom(params)
  return (
    <>
      <header className="sticky top-0 z-20 bg-bg">
        <div className="page flex items-center justify-between py-2.5">
          <div className="flex items-center gap-2">
            <HomeLink slug={slug} />
            <div data-tour="game">
              <GameSelector slug={slug} />
            </div>
          </div>
          <div className="flex gap-1.5 sm:gap-2">
            <TourButton isNew={(await setting('tour')) !== 'seen'} />
            <DuelLink slug={slug} />
            <NotificationsLink slug={slug} />
            <SettingsLink slug={slug} />
          </div>
        </div>
      </header>
      <main className="page pb-28">{children}</main>
    </>
  )
}
