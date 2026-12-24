import { useSyncExternalStore } from 'react'
import { identifyCard } from './actions'
import { GAMES, type GameSlug } from './games'
import { readText } from './ocr'
import type { Identified } from './types'

/** A photographed card on its way to the collection. */
export type Scan = {
  id: number
  photo: Blob
  /** The photo, for showing it. */
  url: string
  quantity: number
} & ({ status: 'reading' } | { status: 'failed'; error: string } | Identified)

export type FoundScan = Scan & Identified
export const isFound = (scan: Scan): scan is FoundScan => scan.status !== 'reading' && scan.status !== 'failed'

/*
 * Kept outside the screen, so reading goes on while the user looks at another tab. Only ever used in
 * the browser, and gone when the page is closed.
 */
const scans = new Map<GameSlug, Scan[]>()
const NONE: Scan[] = []
const listeners = new Set<() => void>()
let lastId = 0

const get = (slug: GameSlug) => scans.get(slug) ?? NONE
function set(slug: GameSlug, next: Scan[]) {
  scans.set(slug, next)
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The scanned cards that are not in the collection yet, newest first. */
export const useScans = (slug: GameSlug) => useSyncExternalStore(subscribe, () => get(slug), () => NONE)

export const changeScan = (slug: GameSlug, id: number, change: Partial<Pick<Scan, 'quantity'>> | Identified) =>
  set(
    slug,
    get(slug).map((scan) => (scan.id === id ? ({ ...scan, ...change } as Scan) : scan)),
  )

export function removeScan(slug: GameSlug, id: number) {
  const scan = get(slug).find((s) => s.id === id)
  if (!scan) return
  URL.revokeObjectURL(scan.url)
  set(slug, get(slug).filter((s) => s !== scan))
}

/** Starts working out which card is on [photo]. */
export function addScan(slug: GameSlug, photo: Blob) {
  const scan: Scan = { id: ++lastId, photo, url: URL.createObjectURL(photo), quantity: 1, status: 'reading' }
  set(slug, [scan, ...get(slug)])
  void identify(slug, scan)
}

export function retryScan(slug: GameSlug, scan: Scan) {
  const { id, photo, url, quantity } = scan
  const again: Scan = { id, photo, url, quantity, status: 'reading' }
  set(slug, get(slug).map((s) => (s.id === id ? again : s)))
  void identify(slug, again)
}

async function identify(slug: GameSlug, { id, photo }: Scan) {
  const fail = (error: string) => (err: unknown) => {
    console.error(err)
    set(slug, get(slug).map((s): Scan => (s.id === id ? { ...s, status: 'failed', error } : s)))
  }
  const bitmap = await createImageBitmap(photo).catch(fail('This file is not a photo the browser can open.'))
  if (!bitmap) return
  const lines = await readText(bitmap).catch(fail('The photo could not be read.'))
  if (!lines) return
  // The limits of the API; no card has more text than that.
  const text = lines.slice(0, 100).map((line) => ({ ...line, text: line.text.slice(0, 300) }))
  const found = await identifyCard(GAMES[slug].game, text).catch(fail('Could not reach the server.'))
  if (found) changeScan(slug, id, found)
}
