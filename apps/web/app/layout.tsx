import type { Metadata } from 'next'
import { Toaster } from '@/components/toast'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'TCG Collection', template: '%s · TCG Collection' },
  description: 'Track your Magic and Yu-Gi-Oh! cards.',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  )
}
