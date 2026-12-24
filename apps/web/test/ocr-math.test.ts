import { expect, test } from 'vitest'
import { decode, findBoxes } from '../lib/ocr-math'

/** A map with a bar of text around (100, 50), [length] by 6, tilted by [angle]. */
function bar(length: number, angle: number) {
  const map = new Float32Array(200 * 100)
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 200; x++) {
      const along = (x - 100) * Math.cos(angle) + (y - 50) * Math.sin(angle)
      const across = (y - 50) * Math.cos(angle) - (x - 100) * Math.sin(angle)
      if (Math.abs(along) <= length / 2 && Math.abs(across) <= 3) map[y * 200 + x] = 0.9
    }
  }
  return map
}

test.each([0, 0.1, -0.15])('finds a line of text tilted by %f', (angle) => {
  const [box, ...others] = findBoxes(bar(120, angle), 200, 100)
  expect(others).toEqual([])
  expect(box!.angle).toBeCloseTo(angle, 1)
  expect(Math.abs(box!.cx - 100.5)).toBeLessThan(1)
  expect(Math.abs(box!.cy - 50.5)).toBeLessThan(1)
  // Grown by about as much on every side.
  expect(box!.width).toBeGreaterThan(125)
  expect(box!.width).toBeLessThan(140)
  expect(box!.height).toBeGreaterThan(14)
  expect(box!.height).toBeLessThan(22)
})

test('decodes characters, dropping repeats and gaps', () => {
  const steps = [1, 1, 0, 1, 2, 0]
  const scores = steps.flatMap((best) => [0, 1, 2].map((i) => (i === best ? 0.9 : 0.05)))
  expect(decode(scores, steps.length, ['A', 'B'])).toBe('AAB')
  expect(decode([1, 0, 0], 1, ['A', 'B'])).toBeNull()
  expect(decode([0.3, 0.4, 0.3], 1, ['A', 'B'])).toBeNull() // a guess
})
