'use client'

import { usePathname, useRouter } from 'next/navigation'
import { createContext, type ReactNode, use, useEffect, useRef, useState } from 'react'
import { rememberTour } from '@/lib/actions'
import type { GameSlug } from '@/lib/games'
import { type Box, placeBeside, TOUR, type TourStep } from '@/lib/tour'
import { actionButton } from './controls'
import { Icon } from './icons'
import { ThemePicker } from './themes'

const StartTour = createContext(() => {})
const CurrentStep = createContext<TourStep | undefined>(undefined)

/** The category of the catalog that the tour is about right now, whichever one the user chose. */
export const useTourCategory = () => use(CurrentStep)?.category

/** Shows the guided tour over the screens inside it, also while it goes from one to the next. */
export function TourProvider({ slug, children }: { slug: GameSlug; children: ReactNode }) {
  const [index, setIndex] = useState<number>()
  return (
    <StartTour value={() => setIndex(0)}>
      <CurrentStep value={index === undefined ? undefined : TOUR[index]}>{children}</CurrentStep>
      {index !== undefined && (
        <Tour
          slug={slug}
          index={index}
          setIndex={setIndex}
          onEnd={() => {
            setIndex(undefined)
            rememberTour().catch(console.error)
          }}
        />
      )}
    </StartTour>
  )
}

/** Whether the tour started by itself already since the page was loaded. */
let offered = false

/** Starts the tour, which also starts by itself for those who are new. */
export function TourButton({ isNew }: { isNew: boolean }) {
  const start = use(StartTour)
  useEffect(() => {
    if (!isNew || offered) return
    offered = true
    start()
  }, [isNew, start])
  return (
    <button
      type="button"
      data-tour="help"
      aria-label="Guided tour"
      className="press flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-accent"
      onClick={start}
    >
      <Icon name="help" className="size-[18px]" />
    </button>
  )
}

const MARGIN = 6

/** Where the element to point at is right now, or undefined while it is not there. */
function useBox(target: string | undefined) {
  const [found, setFound] = useState<{ target: string; box: Box; round: boolean }>()
  useEffect(() => {
    if (!target) return
    let frame = 0
    let last = ''
    const look = () => {
      frame = requestAnimationFrame(look)
      const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
      if (!element) return
      const { left, top, width, height } = element.getBoundingClientRect()
      // Not below the bars at the top and bottom, which are always in view themselves.
      if (!element.closest('header, nav[aria-label="Main"]') && (top < 50 || top + height > innerHeight - 80)) {
        element.scrollIntoView({ block: 'center' })
      }
      // Rows of pills go past the edge of a phone.
      const from = Math.max(left - MARGIN, 4)
      const to = Math.min(left + width + MARGIN, document.documentElement.clientWidth - 4)
      const box = { left: from, top: top - MARGIN, width: to - from, height: height + 2 * MARGIN }
      const now = JSON.stringify(box)
      if (now === last) return
      last = now
      setFound({ target, box, round: getComputedStyle(element).borderRadius.length > 6 })
    }
    look()
    return () => cancelAnimationFrame(frame)
  }, [target])
  return found?.target === target ? found : undefined
}

function Tour(props: { slug: GameSlug; index: number; setIndex: (index: number) => void; onEnd: () => void }) {
  const { slug, index, setIndex, onEnd } = props
  const step = TOUR[index]!
  const found = useBox(step.target)
  const router = useRouter()
  const path = usePathname()
  const dialog = useRef<HTMLDialogElement>(null)
  const next = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    // Without the ring around it, which is for those who move with the keyboard.
    next.current!.focus({ focusVisible: false } as FocusOptions)
    return () => element.close()
  }, [])

  const goTo = (to: number) => {
    const wanted = TOUR[to]
    if (!wanted) return onEnd()
    setIndex(to)
    const href = `/app/${slug}/${wanted.tab}`
    if (wanted.tab && path !== href) router.replace(href)
  }
  const start = useRef(() => goTo(0))
  useEffect(() => start.current(), [])

  const screen = typeof window === 'undefined' ? { width: 0, height: 0 } : { width: innerWidth, height: innerHeight }
  const hole = found?.box ?? { left: screen.width / 2, top: screen.height / 2, width: 0, height: 0 }
  const isLast = index === TOUR.length - 1
  return (
    <dialog
      ref={dialog}
      aria-label="Guided tour"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent text-ink backdrop:bg-transparent"
      onCancel={(e) => {
        e.preventDefault()
        onEnd()
      }}
    >
      {/* Its shadow darkens everything around what the step is about. */}
      <div
        aria-hidden
        style={hole}
        className={`absolute shadow-[0_0_0_200vmax_rgb(0_0_0/0.7)] motion-safe:transition-all motion-safe:duration-300 ${
          found ? 'outline-2 outline-highlight' : ''
        } ${found?.round ? 'rounded-full' : 'rounded-xl'}`}
      />
      <div style={placeBeside(found?.box, screen)} className="absolute rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <div key={index} className="enter" aria-live="polite">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          <p className="mt-1.5 text-sm text-pretty text-dim">{step.text}</p>
        </div>
        {step.picksTheme && (
          <div className="mt-4">
            <ThemePicker />
          </div>
        )}
        <div className="mt-4 flex items-center gap-3">
          <span className="mono flex-1">
            {index + 1} of {TOUR.length}
          </span>
          {index > 0 && (
            <button type="button" className="press h-10 px-2 text-sm font-medium text-dim" onClick={() => goTo(index - 1)}>
              Back
            </button>
          )}
          <div className="w-28">
            <button ref={next} type="button" className={actionButton(true)} onClick={() => goTo(index + 1)}>
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
        {!isLast && (
          <button type="button" className="mt-1 -mb-2 h-10 text-sm text-muted" onClick={onEnd}>
            Skip the tour
          </button>
        )}
      </div>
    </dialog>
  )
}
