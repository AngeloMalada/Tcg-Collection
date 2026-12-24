import type { Metadata } from 'next'
import { LoginForm } from './form'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: PageProps<'/app/login'>) {
  const { next } = await searchParams
  return (
    <main className="enter mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <LoginForm next={typeof next === 'string' ? next : ''} />
    </main>
  )
}
