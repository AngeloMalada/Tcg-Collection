// Puts what lib/ocr.worker.ts downloads in public/ocr: the text models CardDrop's OCR is based on
// (PP-OCR, small enough for phones) and the runtime for them. Runs before `dev` and `build`.
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const models = join(dirname(require.resolve('@gutenye/ocr-models/node')), 'assets')
const target = join(dirname(fileURLToPath(import.meta.url)), '../public/ocr')

mkdirSync(target, { recursive: true })
copyFileSync(join(models, 'ch_PP-OCRv4_det_infer.onnx'), join(target, 'detect.onnx'))
copyFileSync(join(models, 'ch_PP-OCRv4_rec_infer.onnx'), join(target, 'read.onnx'))
copyFileSync(join(models, 'ppocr_keys_v1.txt'), join(target, 'characters.txt'))
copyFileSync(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'), join(target, 'runtime.wasm'))
