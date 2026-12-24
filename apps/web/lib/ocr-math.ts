/** Turns the output of the text models into boxes and characters. Kept apart from the worker for the tests. */

/** A line of text on a picture, possibly tilted: its middle, size, and angle in radians. */
export type Box = { cx: number; cy: number; width: number; height: number; angle: number }

const IS_TEXT = 0.3
const MIN_SCORE = 0.5
/** The model marks only the core of a line; this grows it back to the whole line. */
const GROW = 1.6

/** Finds the lines of text in the model's map, which says for every pixel how likely it is text. */
export function findBoxes(map: ArrayLike<number>, width: number, height: number): Box[] {
  const seen = new Uint8Array(width * height)
  const boxes: Box[] = []
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || map[start]! <= IS_TEXT) continue
    const area = [start]
    seen[start] = 1
    for (let i = 0; i < area.length; i++) {
      const at = area[i]!
      const x = at % width
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next < 0 || next >= seen.length || seen[next] || map[next]! <= IS_TEXT) continue
        seen[next] = 1
        area.push(next)
      }
    }
    const score = area.reduce((sum, at) => sum + map[at]!, 0) / area.length
    if (area.length >= 12 && score >= MIN_SCORE) boxes.push(boxAround(area, width))
  }
  return boxes.sort((a, b) => a.cy - b.cy)
}

function boxAround(area: number[], mapWidth: number): Box {
  const xs = area.map((at) => at % mapWidth)
  const ys = area.map((at) => Math.floor(at / mapWidth))
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
  const [mx, my] = [mean(xs), mean(ys)]
  const varX = mean(xs.map((x) => (x - mx) ** 2))
  const varY = mean(ys.map((y) => (y - my) ** 2))
  const cov = mean(xs.map((x, i) => (x - mx) * (ys[i]! - my)))
  // The direction the pixels stretch in. Blobs have none, and steep ones are not lines of text.
  let angle = varX > 4 * varY || Math.abs(cov) > varY ? Math.atan2(2 * cov, varX - varY) / 2 : 0
  if (Math.abs(angle) > Math.PI / 6) angle = 0
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  xs.forEach((x, i) => {
    const along = (x - mx) * cos + (ys[i]! - my) * sin
    const across = (ys[i]! - my) * cos - (x - mx) * sin
    left = Math.min(left, along)
    right = Math.max(right, along)
    top = Math.min(top, across)
    bottom = Math.max(bottom, across)
  })
  const [w, h] = [right - left + 1, bottom - top + 1]
  const grow = (w * h * GROW) / (2 * (w + h))
  const [along, across] = [(left + right) / 2, (top + bottom) / 2]
  return {
    // Pixels are counted from their corner.
    cx: mx + along * cos - across * sin + 0.5,
    cy: my + along * sin + across * cos + 0.5,
    width: w + 2 * grow,
    height: h + 2 * grow,
    angle,
  }
}

/** Reads the model's answer, a score for every character at every step. Null when it is mostly guessing. */
export function decode(scores: ArrayLike<number>, steps: number, characters: string[]): string | null {
  const size = scores.length / steps
  let text = ''
  let sure = 0
  let count = 0
  let previous = 0
  for (let step = 0; step < steps; step++) {
    let best = 0
    for (let i = 1; i < size; i++) if (scores[step * size + i]! > scores[step * size + best]!) best = i
    // 0 separates characters; the same one twice in a row is one character.
    if (best !== 0 && best !== previous) {
      text += characters[best - 1] ?? ''
      sure += scores[step * size + best]!
      count++
    }
    previous = best
  }
  return count > 0 && sure / count >= 0.5 ? text.trim() || null : null
}
