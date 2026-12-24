'use client'

import { type ReactNode, useEffect, useEffectEvent, useRef } from 'react'
import { Icon } from './icons'

/** A sheet that is open for as long as it is rendered: from the bottom on phones, centred on larger screens. */
export function Dialog(props: {
  title: string
  heading?: ReactNode
  onClose: () => void
  /** Closes the sheet as if the user did, for when it has done its work. */
  closed?: boolean
  /** Appears at once, for when it takes the place of another sheet. */
  still?: boolean
  children: ReactNode
}) {
  const { onClose, closed } = props
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  /** Lets the sheet leave before it is taken away. */
  const leave = async () => {
    const dialog = ref.current!
    if (!dialog.open) return // already on its way
    dialog.close()
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
    onClose()
  }
  const leaveNow = useEffectEvent(leave)
  useEffect(() => {
    if (closed) void leaveNow()
  }, [closed])
  return (
    <dialog
      ref={ref}
      aria-label={props.title}
      data-still={props.still || undefined}
      onCancel={(e) => {
        e.preventDefault()
        void leave()
      }}
      onClick={(e) => e.target === e.currentTarget && void leave()}
      className="sheet mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border border-border bg-surface text-ink backdrop:bg-black/60 sm:mb-auto sm:rounded-2xl"
    >
      <div className="p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">{props.heading ?? <h2 className="text-lg font-semibold">{props.title}</h2>}</div>
          <button
            type="button"
            className="-mt-2 -mr-2 flex size-10 shrink-0 items-center justify-center text-dim"
            onClick={leave}
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>
        {props.children}
      </div>
    </dialog>
  )
}
