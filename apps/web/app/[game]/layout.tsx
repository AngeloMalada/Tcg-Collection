import { gameFrom } from '@/lib/api'

export default async function GameLayout({ children, params }: LayoutProps<'/[game]'>) {
  const { slug } = await gameFrom(params)
  return <div style={{ '--accent': `var(--${slug})` } as React.CSSProperties}>{children}</div>
}
