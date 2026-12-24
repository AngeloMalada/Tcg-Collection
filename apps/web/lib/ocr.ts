import type { Answer, Request, TextLine } from './ocr.worker'

export type { TextLine }

let worker: Worker | undefined
let lastId = 0
const waiting = new Map<number, { resolve: (lines: TextLine[]) => void; reject: (err: Error) => void }>()

function ask(photo?: ImageBitmap, lookSize?: number): Promise<TextLine[]> {
  if (!worker) {
    worker = new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      const request = waiting.get(data.id)
      waiting.delete(data.id)
      if ('error' in data) request?.reject(new Error(data.error))
      else request?.resolve(data.lines)
    }
    // It could not start, or ran out of memory: begin again with the next photo.
    worker.onerror = () => {
      worker?.terminate()
      worker = undefined
      for (const { reject } of waiting.values()) reject(new Error('The text reader stopped.'))
      waiting.clear()
    }
  }
  const id = ++lastId
  const request: Request = { id, photo, lookSize }
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage(request, photo ? [photo] : [])
  })
}

/** Downloads the text models ahead of the first photo. */
export const prepareReader = () => ask().then(() => {})

/** The lines of text on a photo. A smaller [lookSize] is faster, but misses small text. */
export const readText = (photo: ImageBitmap, lookSize?: number) => ask(photo, lookSize)
