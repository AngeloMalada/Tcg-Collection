'use client'

import { useActionState, useState } from 'react'
import { actionButton } from '@/components/controls'
import { authenticate } from '@/lib/actions'

export function LoginForm() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [state, submit, busy] = useActionState(authenticate.bind(null, mode), {})
  // Kept by the browser when a friend's list was opened without being signed in.
  const submitWithHash = (form: FormData) => {
    form.set('hash', window.location.hash)
    submit(form)
  }
  const registering = mode === 'register'

  return (
    <>
      <h1 className="text-2xl font-semibold">{registering ? 'Create an account' : 'Sign in to TCG Collection'}</h1>
      <p className="mt-2 text-dim">
        {registering
          ? 'There is no password reset, so keep your password somewhere safe.'
          : 'Use the same account as in the Android app.'}
      </p>
      <form action={submitWithHash} className="mt-6 grid gap-4">
        <label className="field-label">
          Username
          <input
            className="field"
            name="username"
            defaultValue={state.username}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
        </label>
        <label className="field-label">
          Password
          <input
            className="field"
            name="password"
            type="password"
            autoComplete={registering ? 'new-password' : 'current-password'}
            minLength={registering ? 8 : undefined}
            required
          />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
        <button className={actionButton(true)} disabled={busy}>
          {busy ? 'One moment…' : registering ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <button
        type="button"
        className="mt-4 h-10 text-sm text-dim underline underline-offset-4"
        onClick={() => setMode(registering ? 'login' : 'register')}
      >
        {registering ? 'I already have an account' : 'Create a new account'}
      </button>
    </>
  )
}
