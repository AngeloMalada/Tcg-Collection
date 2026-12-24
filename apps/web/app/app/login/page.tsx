import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Sign in' }

/** Signs in, and signs up whoever is new. */
export default async function LoginPage({ searchParams }: PageProps<'/app/login'>) {
  const { next } = await searchParams
  // Someone who opened a list and had to sign in first gets back to it.
  const destination = typeof next === 'string' && /^\/lists\/[\w-]+$/.test(next) ? next : '/app'
  return (
    <main className="enter grid min-h-dvh place-content-center px-4 py-10">
      <SignIn routing="hash" withSignUp forceRedirectUrl={destination} signUpForceRedirectUrl={destination} />
    </main>
  )
}
