import { expect, test } from 'vitest'
import { placeBeside } from '../lib/tour'

test('the explanation of the tour stays on the screen, on the side with more room', () => {
  const phone = { width: 360, height: 700 }
  expect(placeBeside({ left: 310, top: 10, width: 36, height: 36 }, phone)).toEqual({ width: 328, left: 16, top: 60 })
  expect(placeBeside({ left: 20, top: 630, width: 60, height: 48 }, phone)).toEqual({ width: 328, left: 16, bottom: 84 })
  const monitor = { width: 1400, height: 900 }
  expect(placeBeside({ left: 1300, top: 10, width: 36, height: 36 }, monitor)).toEqual({ width: 352, left: 1032, top: 60 })
  expect(placeBeside({ left: 600, top: 100, width: 100, height: 50 }, monitor)).toEqual({ width: 352, left: 474, top: 164 })
  expect(placeBeside(undefined, monitor)).toEqual({ width: 352, left: 524, top: 270 })
})
