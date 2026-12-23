import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/*
 * What a screen looked like when it was left, for when the user comes back to it: like the Android
 * app, for as long as the app stays open. Only ever written in the browser.
 */
const memory = new Map<string, unknown>()

export function useRemembered<T>(key: string, initial: T) {
  const [value, setValue] = useState(() => (memory.has(key) ? (memory.get(key) as T) : initial))
  const set = (next: T) => {
    memory.set(key, next)
    setValue(next)
  }
  return [value, set] as const
}

export function useRememberedScroll(key: string) {
  useLayoutEffect(() => {
    if (memory.has(key)) window.scrollTo(0, memory.get(key) as number)
    const remember = () => memory.set(key, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [key])
}

const PAGE = 60

/**
 * The first [items], and more of them as the element with the returned ref comes near the screen.
 * Starts over when [filter] changes.
 */
export function useGrowing<T>(items: T[], screen: string, filter: string) {
  const [grown, setGrown] = useRemembered(`limit:${screen}`, { filter, limit: PAGE })
  const limit = grown.filter === filter ? grown.limit : PAGE
  const end = useRef<HTMLDivElement>(null)
  const more = items.length > limit
  useEffect(() => {
    if (!more) return
    const observer = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && setGrown({ filter, limit: limit + PAGE }),
      { rootMargin: '1500px' },
    )
    observer.observe(end.current!)
    return () => observer.disconnect()
  })
  return [more ? items.slice(0, limit) : items, end] as const
}
