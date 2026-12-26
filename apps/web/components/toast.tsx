'use client'

import { useEffect, useState } from 'react'

/** Something to do about a message, such as undoing what it tells. */
type Action = { label: string; run: () => void }
let show: (message: string, action?: Action) => void = () => {}

/** Shows a short message at the bottom of the screen. */
export const toast = (message: string, action?: Action) => show(message, action)

export function Toaster() {
  const [message, setMessage] = useState<{ id: number; text: string; action?: Action }>()
  useEffect(() => {
    show = (text, action) => setMessage((last) => ({ id: (last?.id ?? 0) + 1, text, action }))
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(undefined), message.action ? 10_000 : 5000)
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
          style={message.action && { animationDuration: '10s' }}
          className="toast fixed inset-x-4 top-auto bottom-24 m-auto w-fit max-w-md rounded-lg bg-ink px-4 py-3 text-sm text-bg"
        >
          {message.text}
          {message.action && (
            <button
              type="button"
              className="-my-2 ml-3 py-2 font-semibold underline underline-offset-4"
              onClick={() => {
                message.action!.run()
                setMessage(undefined)
              }}
            >
              {message.action.label}
            </button>
          )}
        </p>
      )}
    </div>
  )
}
