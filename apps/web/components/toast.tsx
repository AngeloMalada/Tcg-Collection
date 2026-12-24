'use client'

import { useEffect, useState } from 'react'

let show: (message: string) => void = () => {}

/** Shows a short message at the bottom of the screen. */
export const toast = (message: string) => show(message)

export function Toaster() {
  const [message, setMessage] = useState<{ id: number; text: string }>()
  useEffect(() => {
    show = (text) => setMessage((last) => ({ id: (last?.id ?? 0) + 1, text }))
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), 5000)
    return () => clearTimeout(timer)
  }, [message])
  // A popover, so it also shows above an open dialog.
  return (
    <div role="status">
      {message && (
        <p
          key={message.id}
          popover="manual"
          ref={(el) => el?.showPopover()}
          className="toast fixed inset-x-4 top-auto bottom-24 m-auto w-fit max-w-md rounded-lg bg-ink px-4 py-3 text-sm text-bg"
        >
          {message.text}
        </p>
      )}
    </div>
  )
}
