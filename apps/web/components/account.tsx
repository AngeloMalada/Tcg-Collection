import { ClerkProvider } from '@clerk/nextjs'
import type { ReactNode } from 'react'

/** For the parts of the site where people can be signed in. Clerk's screens get the colours of globals.css. */
export function AccountProvider({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider
      signInUrl="/app/login"
      signInFallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
      appearance={{
        variables: {
          colorBackground: 'var(--surface)',
          colorForeground: 'var(--ink)',
          colorMutedForeground: 'var(--dim)',
          colorPrimary: 'var(--ink)',
          colorPrimaryForeground: 'var(--bg)',
          colorInput: 'var(--bg)',
          colorInputForeground: 'var(--ink)',
          colorNeutral: 'var(--ink)',
          colorBorder: 'var(--border)',
          colorMuted: 'var(--raised)',
          colorDanger: 'var(--danger)',
          borderRadius: '0.5rem',
          fontFamily: 'inherit',
        },
        options: { socialButtonsVariant: 'blockButton' },
        elements: {
          cardBox: { border: '1px solid var(--border)', boxShadow: 'none' },
          socialButtons: { display: 'flex', flexDirection: 'column' },
          socialButtonsBlockButton: { height: '2.75rem', border: '1px solid var(--border)', boxShadow: 'none' },
        },
      }}
    >
      {children}
    </ClerkProvider>
  )
}
