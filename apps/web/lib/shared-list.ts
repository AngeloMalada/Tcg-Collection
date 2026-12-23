import type { Game } from './games'
import type { ListType } from './types'

/*
 * Want and trade lists travel between friends inside a link or as text, exactly as the Android
 * app writes and reads them (data/model/CardLists.kt), so both apps open each other's lists.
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
export type SharedList = { listType: ListType | null; game: Game | null; lines: SharedLine[] }

const line = (quantity: number, name: string, setCode: string | null, collectorNumber: string | null, foil: boolean) => ({
  quantity,
  name,
  setCode: setCode || null,
  collectorNumber: collectorNumber || null,
  foil,
})

// --- Text ---

const HEADER_PREFIX = 'TCG Vault'
const GAME_NAMES: Record<Game, string> = { MTG: 'Magic: The Gathering', YUGIOH: 'Yu-Gi-Oh!' }

/** "TCG Vault · Want list · Magic: The Gathering", then "2x Lightning Bolt [M10 #146]" and so on. */
export function formatText(listType: ListType, game: Game, lines: SharedLine[]): string {
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  const rows = lines
    .filter((l) => l.quantity > 0 && l.name.trim())
    .sort(
      (a, b) =>
        compare(a.name.toLowerCase(), b.name.toLowerCase()) ||
        compare(a.setCode ?? '', b.setCode ?? '') ||
        compare(a.collectorNumber ?? '', b.collectorNumber ?? ''),
    )
    .map((l) => {
      const printing = l.setCode ? ` [${l.setCode}${l.collectorNumber ? ` #${l.collectorNumber}` : ''}]` : ''
      return `${l.quantity}x ${l.name.trim()}${printing}${l.foil ? (game === 'YUGIOH' ? ' *Holo*' : ' *Foil*') : ''}`
    })
  return [`${HEADER_PREFIX} · ${listType === 'WANT' ? 'Want' : 'Trade'} list · ${GAME_NAMES[game]}`, ...rows].join('\n')
}

function detectListType(text: string): ListType | null {
  const wants = /\bwants?\b|\bwishlist\b|\bwish list\b|\blooking for\b/i.test(text)
  const trades = /\btrades?\b|\bfor trade\b|\btradelist\b|\bhaves?\b/i.test(text)
  return wants === trades ? null : wants ? 'WANT' : 'TRADE'
}

const detectGame = (text: string): Game | null =>
  /yu-gi-oh|yugioh|\bygo\b/i.test(text) ? 'YUGIOH' : /magic|\bmtg\b/i.test(text) ? 'MTG' : null

const isHeader = (text: string) =>
  text.toLowerCase().startsWith(HEADER_PREFIX.toLowerCase()) ||
  (!/^\d/.test(text) && detectListType(text) !== null && /list|·|:$/i.test(text))

/** Reads a list written by either app, exported by another one, or typed by hand. */
export function parseText(text: string): SharedList {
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
export function parseLine(raw: string): SharedLine | null {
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

const WEB_BASE = 'https://angelomalada.github.io/Tcg-Collection/list/#'
const LINK = /(?:tcgvault:\/\/list\/?\?|\/list\/?#)([dzr])=([A-Za-z0-9_.~=-]+)/i

/** A decoded list is at most this large; guards against a hostile link inflating to gigabytes. */
const MAX_DECODED = 512 * 1024

/** A link that opens the list in either app, or on a web page for people who have neither. */
export async function encodeLink(listType: ListType, game: Game, lines: SharedLine[]): Promise<string> {
  const text = encodeCompact(listType, game, lines)
  const compressed = `z=${await deflate(text)}`
  const plain = /^[A-Za-z0-9 \n*=-]+$/.test(text)
    ? `r=${text.replaceAll(' ', '.').replaceAll('\n', '_').replaceAll('*', '~')}`
    : null
  return WEB_BASE + (plain && plain.length <= compressed.length ? plain : compressed)
}

/** The list in the first share link found in [raw], or [raw] itself read as text. */
export async function readList(raw: string): Promise<SharedList> {
  return (await decodeLink(raw)) ?? parseText(raw)
}

/** What to put after `/list#` in this app to open [raw], which may be a link or text. */
export async function toHash(raw: string): Promise<string> {
  const link = LINK.exec(raw)
  if (link && (await decodeLink(raw))) return `${link[1]!.toLowerCase()}=${link[2]}`
  return `d=${await deflate(raw)}`
}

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
function encodeCompact(listType: ListType, game: Game, lines: SharedLine[]): string {
  const rows = lines.flatMap((l) => {
    const set = l.setCode?.trim() ?? ''
    const number = l.collectorNumber?.trim() ?? ''
    const name = l.name.trim().replace(/\s+/g, ' ')
    const hasPrinting = set && number && !set.includes(' ') && !number.includes(' ')
    if (l.quantity <= 0 || (!hasPrinting && !name)) return []
    const saysSet = game === 'YUGIOH' && number.toLowerCase().startsWith(`${set.toLowerCase()}-`)
    const card = !hasPrinting ? `=${name}` : saysSet ? number : `${set} ${number}`
    return [`${l.quantity}${l.foil ? '*' : ''} ${card}`]
  })
  return [`${listType === 'WANT' ? 'W' : 'T'}${game === 'YUGIOH' ? 'Y' : 'M'}`, ...rows].join('\n')
}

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

async function deflate(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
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
