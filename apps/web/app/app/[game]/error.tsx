'use client'

import { useRouter } from 'next/navigation'
import { startTransition } from 'react'
import { actionButton } from '@/components/controls'

export default function ErrorPage({ reset }: { reset: () => void }) {
  const router = useRouter()
  const retry = () =>
    startTransition(() => {
      router.refresh()
      reset()
    })
  return (
    <div className="py-20 text-center">
      <p className="font-medium">This page could not be loaded.</p>
      <p className="mt-1 text-dim">The server may be busy fetching cards. Trying again usually helps.</p>
      <button className={`mx-auto mt-5 max-w-40 ${actionButton()}`} onClick={retry}>
        Try again
      </button>
    </div>
  )
}
