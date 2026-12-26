import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Sign in' }

/** Signs in, and signs up whoever is new. */
export default async function LoginPage({ searchParams }: PageProps<'/app/login'>) {
  const { next } = await searchParams
  // Someone who opened a list and had to sign in first gets back to it.
  const destination = typeof next === 'string' && /^\/(?:lists|decks|people)\/[\w-]+$/.test(next) ? next : '/app'
  return (
    <main className="enter grid min-h-dvh place-content-center px-4 py-10">
      <SignIn routing="hash" withSignUp forceRedirectUrl={destination} signUpForceRedirectUrl={destination} />
      <p className="mt-5 text-center text-xs text-muted">
        By signing in you agree to the{' '}
        <a href="/terms" className="underline underline-offset-4 hover:text-ink">terms of service</a> and{' '}
        <a href="/privacy" className="underline underline-offset-4 hover:text-ink">privacy policy</a>.
      </p>
    </main>
  )
}
