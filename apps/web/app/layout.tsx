import type { Metadata } from 'next'
import { Toaster } from '@/components/toast'
import { setting } from '@/lib/api'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'TCG Collection', template: '%s · TCG Collection' },
  description: 'Track your Magic and Yu-Gi-Oh! cards.',
}

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  // The theme switch changes the attribute in the browser, ahead of the server.
  const theme = (await setting('theme')) === 'light' ? 'light' : 'dark'
  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  )
}
