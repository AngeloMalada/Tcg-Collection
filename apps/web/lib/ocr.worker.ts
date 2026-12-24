import * as ort from 'onnxruntime-web/wasm'
import { type Box, decode, findBoxes } from './ocr-math'

/** Reads the text on photos, off the main thread. The photos stay in the browser. */

export type TextLine = { text: string; x: number; y: number; height: number }
export type Request = { id: number; photo?: ImageBitmap; lookSize?: number }
export type Answer = { id: number; lines: TextLine[] } | { id: number; error: string }

/** The longest side of the picture in which text is looked for, unless asked otherwise; it is read at full resolution. */
const LOOK_SIZE = 1088
const LINE_HEIGHT = 48
const MAX_LINES = 60

ort.env.wasm.numThreads = 1 // more would need headers that block card art from other sites
ort.env.wasm.wasmPaths = { wasm: '/ocr/runtime.wasm' }

async function load() {
  const session = (file: string) => ort.InferenceSession.create(`/ocr/${file}`, { executionProviders: ['wasm'] })
  const characters = fetch('/ocr/characters.txt').then((res) => {
    if (!res.ok) throw new Error(`Characters: ${res.status}`)
    return res.text()
  })
  const [finder, reader, text] = await Promise.all([session('detect.onnx'), session('read.onnx'), characters])
  return { finder, reader, characters: [...text.replace(/\r/g, '').replace(/\n$/, '').split('\n'), ' '] }
}
let loading: ReturnType<typeof load> | undefined
const models = () =>
  (loading ??= load().catch((err) => {
    loading = undefined // so the next photo tries again
    throw err
  }))

const canvas = new OffscreenCanvas(1, 1)
const ctx = canvas.getContext('2d', { willReadFrequently: true })!

/** Draws on the canvas and returns it the way the models want pixels: blue, green, red, each from −1 to 1. */
function pixels(width: number, height: number, draw: () => void) {
  canvas.width = width
  canvas.height = height
  ctx.imageSmoothingQuality = 'high'
  draw()
  const { data } = ctx.getImageData(0, 0, width, height)
  const size = width * height
  const values = new Float32Array(3 * size)
  for (let i = 0; i < size; i++) {
    for (let channel = 0; channel < 3; channel++) values[channel * size + i] = data[i * 4 + 2 - channel]! / 127.5 - 1
  }
  return new ort.Tensor('float32', values, [1, 3, height, width])
}

async function run(session: ort.InferenceSession, input: ort.Tensor) {
  const output = (await session.run({ [session.inputNames[0]!]: input }))[session.outputNames[0]!]!
  return { dims: output.dims, data: output.data as Float32Array }
}

async function read(photo: ImageBitmap, lookSize = LOOK_SIZE): Promise<TextLine[]> {
  const { finder, reader, characters } = await models()
  const scale = Math.min(1, lookSize / Math.max(photo.width, photo.height))
  // The model wants multiples of 32.
  const width = Math.max(32, Math.round((photo.width * scale) / 32) * 32)
  const height = Math.max(32, Math.round((photo.height * scale) / 32) * 32)
  const map = await run(finder, pixels(width, height, () => ctx.drawImage(photo, 0, 0, width, height)))
  const [toX, toY] = [photo.width / width, photo.height / height]

  const lines: TextLine[] = []
  for (const found of findBoxes(map.data, width, height).slice(0, MAX_LINES)) {
    const box: Box = { ...found, cx: found.cx * toX, cy: found.cy * toY, width: found.width * toX, height: found.height * toY }
    const zoom = LINE_HEIGHT / box.height
    const lineWidth = Math.min(1600, Math.max(16, Math.round(box.width * zoom)))
    const line = pixels(lineWidth, LINE_HEIGHT, () => {
      ctx.translate(lineWidth / 2, LINE_HEIGHT / 2)
      ctx.scale(zoom, zoom)
      ctx.rotate(-box.angle)
      ctx.drawImage(photo, -box.cx, -box.cy)
    })
    const { data, dims } = await run(reader, line)
    const text = decode(data, dims[1]!, characters)
    if (text) lines.push({ text, x: box.cx - box.width / 2, y: box.cy, height: box.height })
  }
  return lines
}

let queue: Promise<unknown> = Promise.resolve()
self.onmessage = ({ data: { id, photo, lookSize } }: MessageEvent<Request>) => {
  queue = queue.then(async () => {
    let answer: Answer
    try {
      if (photo) answer = { id, lines: await read(photo, lookSize) }
      else {
        await models()
        answer = { id, lines: [] }
      }
    } catch (err) {
      console.error(err)
      answer = { id, error: String(err) }
    }
    photo?.close()
    self.postMessage(answer)
  })
}
