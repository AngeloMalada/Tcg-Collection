import type { ReactNode } from 'react'
import { AccountProvider } from '@/components/account'

export default function Layout({ children }: { children: ReactNode }) {
  return <AccountProvider>{children}</AccountProvider>
}
