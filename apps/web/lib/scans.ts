import { identifyCard } from './actions'
import type { Game } from './games'
import { readText } from './ocr'
import type { Identified } from './types'

/** What a photo of a card turned out to be. */
export type ScanResult = { status: 'failed'; error: string } | Identified

/** Works out which card is on [photo]. */
export async function identify(game: Game, photo: Blob): Promise<ScanResult> {
  const fail = (error: string) => (err: unknown) => {
    console.error(err)
    return { status: 'failed', error } as const
  }
  const bitmap = await createImageBitmap(photo).catch(fail('This file is not a photo the browser can open.'))
  if ('status' in bitmap) return bitmap
  const lines = await readText(bitmap).catch(fail('The photo could not be read.'))
  if ('status' in lines) return lines
  // The limits of the API; no card has more text than that.
  const text = lines.slice(0, 100).map((line) => ({ ...line, text: line.text.slice(0, 300) }))
  return identifyCard(game, text).catch(fail('Could not reach the server.'))
}
