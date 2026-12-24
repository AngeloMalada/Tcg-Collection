import { NavBar } from '@/components/chrome'
import { gameFrom } from '@/lib/api'

export default async function GameLayout({ children, params }: LayoutProps<'/app/[game]'>) {
  const { slug } = await gameFrom(params)
  return (
    <div style={{ '--accent': `var(--${slug})` } as React.CSSProperties}>
      {children}
      <NavBar slug={slug} />
    </div>
  )
}
