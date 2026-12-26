import type { Metadata, Viewport } from 'next'
import { Toaster } from '@/components/toast'
import { Visits } from '@/components/visits'
import { setting } from '@/lib/api'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Banishd', template: '%s · Banishd' },
  description: 'Track your Magic and Yu-Gi-Oh! cards.',
  icons: { apple: '/icons/apple-180.png' },
  appleWebApp: { title: 'Banishd' },
}

export async function generateViewport(): Promise<Viewport> {
  // Up to the edges of the screen; what is fixed to one keeps clear of it with env(safe-area-inset-…).
  return { viewportFit: 'cover', themeColor: (await setting('theme')) === 'light' ? '#f6f3fc' : '#0d0818' }
}

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  // The theme switch changes the attribute in the browser, ahead of the server.
  const theme = (await setting('theme')) === 'light' ? 'light' : 'dark'
  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <body>
        {children}
        <Toaster />
        <Visits />
      </body>
    </html>
  )
}
