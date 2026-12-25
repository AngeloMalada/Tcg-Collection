import { NavBar } from '@/components/chrome'
import { TourProvider } from '@/components/tour'
import { gameFrom } from '@/lib/api'

export default async function GameLayout({ children, params }: LayoutProps<'/app/[game]'>) {
  const { slug } = await gameFrom(params)
  return (
    <div style={{ '--accent': `var(--${slug})` } as React.CSSProperties}>
      <TourProvider slug={slug}>
        {children}
        <NavBar slug={slug} />
      </TourProvider>
    </div>
  )
}
