import type { Metadata, Viewport } from 'next'
import { Toaster } from '@/components/toast'
import { Visits } from '@/components/visits'
import { setting } from '@/lib/api'
import { accentFrom, themeFrom, THEMES } from '@/lib/themes'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Banishd', template: '%s · Banishd' },
  description: 'Track your Magic and Yu-Gi-Oh! cards.',
  appleWebApp: { title: 'Banishd' },
}

export async function generateViewport(): Promise<Viewport> {
  // Up to the edges of the screen; what is fixed to one keeps clear of it with env(safe-area-inset-…).
  return { viewportFit: 'cover', themeColor: THEMES[themeFrom(await setting('theme'))].background }
}

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  // Choosing a theme or an accent changes the attributes in the browser, ahead of the server.
  const theme = themeFrom(await setting('theme'))
  const accent = accentFrom(theme, await setting(`accent-${theme}`))
  return (
    <html lang="en" data-theme={theme} data-accent={accent} suppressHydrationWarning>
      <body>
        {children}
        <Toaster />
        <Visits />
      </body>
    </html>
  )
}
