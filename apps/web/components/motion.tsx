'use client'

import { useLayoutEffect, useRef } from 'react'

/*
 * Movement that CSS cannot do by itself. The rest is in globals.css. All of it is off for people who
 * ask their device for less motion.
 */

const allowed = () => !matchMedia('(prefers-reduced-motion: reduce)').matches

/** Makes an icon jump, for something that was just switched on. */
export function pop(element: Element | null) {
  if (element && allowed()) {
    element.animate({ scale: [1, 1.4, 0.92, 1] }, { duration: 350, easing: 'ease-out' })
  }
}

const loaded = new Set<string>()

/** Shows an image softly the first time it has loaded. */
export function fadeIn({ currentTarget: image }: React.SyntheticEvent<HTMLImageElement>) {
  if (loaded.has(image.src)) return
  loaded.add(image.src)
  if (allowed()) image.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' })
}

/** A number that rolls up when it grows and down when it shrinks. */
export function Rolling({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  useLayoutEffect(() => {
    const from = shown.current
    shown.current = value
    if (from === value || !allowed()) return
    ref.current!.animate(
      { translate: [`0 ${value > from ? 50 : -50}%`, '0 0'], opacity: [0, 1] },
      { duration: 160, easing: 'ease-out' },
    )
  }, [value])
  return (
    <span ref={ref} className="inline-block">
      {value}
    </span>
  )
}

type Place = { x: number; y: number }

/**
 * For the ref of a list: items slide to their new place when the order changes, and new ones fade in.
 * What happens outside the screen is left alone.
 */
export function useGlide() {
  const ref = useRef<HTMLUListElement>(null)
  const before = useRef<{ width: number; places: Map<Element, Place> }>(undefined)
  useLayoutEffect(() => {
    const list = ref.current
    if (!list) return
    const items = [...list.children] as HTMLElement[]
    const old = before.current
    const known = old && [...old.places.keys()]
    if (known?.length === items.length && known.every((item, i) => item === items[i])) return

    // Unlike what is on the screen, these places do not include movement that is still going on.
    const places = new Map(
      items.map((item) => [item, { x: item.offsetLeft - list.offsetLeft, y: item.offsetTop - list.offsetTop }]),
    )
    before.current = { width: list.offsetWidth, places }
    if (!old || old.width !== list.offsetWidth || !allowed()) return

    const top = list.getBoundingClientRect().top
    const onScreen = ({ y }: Place, height: number) => top + y < innerHeight && top + y + height > 0
    const visible = items
      .map((item) => ({ item, height: item.offsetHeight, from: old.places.get(item), to: places.get(item)! }))
      .filter(({ to, height }) => onScreen(to, height))
    for (const { item, height, from, to } of visible) {
      if (!from || !onScreen(from, height)) {
        item.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' })
      } else if (from.x !== to.x || from.y !== to.y) {
        // Added to a movement that is still going on, so that it does not jump.
        item.animate(
          { transform: [`translate(${from.x - to.x}px, ${from.y - to.y}px)`, 'translate(0, 0)'] },
          { duration: 260, easing: 'cubic-bezier(0.2, 0, 0, 1)', composite: 'add' },
        )
      }
    }
  })
  return ref
}

/** Changes how the whole page looks, fading from the old look to the new. */
export function crossfade(change: () => void) {
  if (allowed() && 'startViewTransition' in document) document.startViewTransition(change)
  else change()
}
