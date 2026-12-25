import type { Game } from './games'

/*
 * Up to version 1.3.1 of the Android app a shared list travelled inside its link. This reads those
 * links, which people still have in their chats. Lists now live on the server.
 */

export type SharedLine = {
  quantity: number
  /** Empty in a link that only says which printing it is. */
  name: string
  /** No printing means any version will do. */
  setCode: string | null
  collectorNumber: string | null
  foil: boolean
}
export type SharedList = { listType: 'WANT' | 'TRADE' | null; game: Game | null; lines: SharedLine[] }

const line = (quantity: number, name: string, setCode: string | null, collectorNumber: string | null, foil: boolean) => ({
  quantity,
  name,
  setCode: setCode || null,
  collectorNumber: collectorNumber || null,
  foil,
})

// --- Text ---

const HEADER_PREFIX = 'TCG Vault'
function detectListType(text: string): SharedList['listType'] {
  const wants = /\bwants?\b|\bwishlist\b|\bwish list\b|\blooking for\b/i.test(text)
  const trades = /\btrades?\b|\bfor trade\b|\btradelist\b|\bhaves?\b/i.test(text)
  return wants === trades ? null : wants ? 'WANT' : 'TRADE'
}

const detectGame = (text: string): Game | null =>
  /yu-gi-oh|yugioh|\bygo\b/i.test(text) ? 'YUGIOH' : /magic|\bmtg\b/i.test(text) ? 'MTG' : null

const isHeader = (text: string) =>
  text.toLowerCase().startsWith(HEADER_PREFIX.toLowerCase()) ||
  (!/^\d/.test(text) && detectListType(text) !== null && /list|·|:$/i.test(text))

/** Reads a list written as text by either app or by hand. */
function parseText(text: string): SharedList {
  const list: SharedList = { listType: null, game: null, lines: [] }
  for (const raw of text.split(/\r?\n/)) {
    const row = raw.trim() // also drops a byte order mark
    if (!row || row.startsWith('//') || row.startsWith('#')) continue
    if (list.lines.length === 0 && isHeader(row)) {
      list.listType ??= detectListType(row)
      list.game ??= detectGame(row)
      continue
    }
    if (row.endsWith(':')) continue // "Sideboard:"
    const card = parseLine(row)
    if (card) list.lines.push(card)
  }
  return list
}

/** "2x Sol Ring [C21 #263] *Foil*", "2 Sol Ring (C21) 263", "- Sol Ring" and the like. */
function parseLine(raw: string): SharedLine | null {
  let rest = raw.trim().replace(/^-?•?\*?/, '').trim()
  let quantity = 1
  const counted = /^(\d{1,3})\s*[xX]?\s+(.+)$/.exec(rest)
  if (counted) {
    quantity = Number(counted[1])
    rest = counted[2]!.trim()
  }
  const markers = /(\s+\*[^*]+\*)+\s*$/.exec(rest)
  const foil = markers !== null && /\*\s*(f|foil|holo|holofoil|etched)\s*\*/i.test(markers[0])
  if (markers) rest = rest.slice(0, markers.index).trim()

  const printing =
    /\s*\[\s*([^\]#]*?)\s*(?:#\s*([^\]]*?)\s*)?\]\s*$/.exec(rest) ??
    /\s+\(([A-Za-z0-9]{2,8})\)(?:\s+([A-Za-z0-9★-]+))?\s*$/.exec(rest)
  if (printing) rest = rest.slice(0, printing.index).trim()
  if (!rest || quantity <= 0) return null
  return line(quantity, rest, printing?.[1] ?? null, printing?.[2] ?? null, foil)
}

// --- Links ---

const LINK = /(?:sidedecked:\/\/list\/?\?|\/list\/?#)([dzr])=([A-Za-z0-9_.~=-]+)/i

/** A decoded list is at most this large; guards against a hostile link inflating to gigabytes. */
const MAX_DECODED = 512 * 1024

/** The list inside the first share link in [text], or null if there is none that can be read. */
export async function decodeLink(text: string): Promise<SharedList | null> {
  const [, kind, value = ''] = LINK.exec(text) ?? []
  if (!kind) return null
  let list: SharedList | null
  if (kind.toLowerCase() === 'r') {
    list = decodeCompact(value.replaceAll('_', '\n').replaceAll('.', ' ').replaceAll('~', '*'))
  } else {
    const inflated = await inflate(/^[\w-]*/.exec(value)![0])
    if (inflated === null) return null
    // d= links, from older versions and pasted text, carry the list as text.
    list = kind.toLowerCase() === 'd' ? parseText(inflated) : decodeCompact(inflated)
  }
  return list && list.lines.length > 0 ? list : null
}

/*
 * The short form inside links: "WY" (want list, Yu-Gi-Oh!), then one card per row:
 * "2 RA01-EN008", "1* M10 146" (foil) or "3 =Pot of Greed" (any version).
 */
function decodeCompact(text: string): SharedList | null {
  const [header = '', ...rows] = text.split('\n')
  const [, type, game] = /^([WT])([YM])$/i.exec(header.trim()) ?? []
  if (!type || !game) return null
  const lines = rows.flatMap((row) => {
    const [, count, star, rest = ''] = /^(\d{1,3})(\*?)\s+(.+)$/.exec(row.trim()) ?? []
    const quantity = Number(count ?? 0)
    if (quantity < 1) return []
    const foil = star === '*'
    if (rest.startsWith('=')) return rest.slice(1).trim() ? [line(quantity, rest.slice(1).trim(), null, null, foil)] : []
    const [first = '', second] = rest.split(/ +/)
    if (second) return [line(quantity, '', first, second, foil)]
    return first.includes('-') ? [line(quantity, '', first.split('-')[0]!, first, foil)] : []
  })
  return { listType: type.toUpperCase() === 'W' ? 'WANT' : 'TRADE', game: game.toUpperCase() === 'Y' ? 'YUGIOH' : 'MTG', lines }
}

/** The text inside base64url deflated data, or null when it is damaged or too large. */
async function inflate(base64url: string): Promise<string | null> {
  try {
    const binary = atob(base64url.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
    const chunks: Uint8Array<ArrayBuffer>[] = []
    for (let size = 0; ; ) {
      const { done, value } = await reader.read()
      if (done) return await new Blob(chunks).text()
      chunks.push(value)
      size += value.length
      if (size > MAX_DECODED) {
        await reader.cancel()
        return null
      }
    }
  } catch {
    return null
  }
}
