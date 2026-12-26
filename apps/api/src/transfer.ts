import { and, eq, sql } from 'drizzle-orm'
import { getCards, saveMagicCards, saveYugiohPrintings } from './catalog.js'
import { db } from './db.js'
import { nameKey } from './names.js'
import { plainNumber } from './scan.js'
import { type CardRow, cards, type Game } from './schema.js'
import * as upstream from './upstream.js'

/*
 * Collections as files. We write CSV, and read that of other apps too, as well as plain lists of cards
 * with their set. The Android app writes the same columns (CollectionFile.kt).
 */

const COLUMNS = ['Quantity', 'Name', 'Set code', 'Set name', 'Collector number', 'Rarity', 'Card ID', 'Foil']

type Exported = Pick<CardRow, 'id' | 'name' | 'collectorNumber' | 'rarity'> & { quantity: number; foil: boolean; setCode: string; setName: string }

const quoted = (value: string) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)

export const toCsv = (rows: Exported[]) =>
  [COLUMNS, ...rows.map((c) => [String(c.quantity), c.name, c.setCode, c.setName, c.collectorNumber, c.rarity, c.id, c.foil ? 'foil' : ''])]
    .map((row) => `${row.map(quoted).join(',')}\r\n`)
    .join('')

/** One card of a file. What the file does not say is empty. */
export type Row = {
  /** As it was in the file, or close to it. */
  text: string
  quantity: number
  name: string
  setCode: string
  number: string
  rarity: string
  /** Of our own, or of Scryfall. */
  id: string
  foil: boolean
}

/** What other apps call the columns, without spaces and capitals. */
const NAMES: Record<Exclude<keyof Row, 'text'>, string[]> = {
  quantity: ['quantity', 'count', 'qty', 'amount', 'cardq'],
  name: ['name', 'cardname', 'card'],
  setCode: ['setcode', 'editioncode', 'edition', 'set', 'cardset'],
  number: ['collectornumber', 'cardnumber', 'cardcode', 'number'],
  rarity: ['rarity', 'cardrarity'],
  id: ['cardid', 'scryfallid', 'id'],
  foil: ['foil', 'printing', 'finish', 'isfoil', 'foiling'],
}

/** How apps say that a card is foil. Etched ones are too, and only come that way. */
const FOIL = /^(?!non|not)(?:.*\bfoil\b.*|.*\betched\b.*|holo|yes|true|1)$/i
/** The same in a line of text, after the card: "*F*", "*E*" or "(foil)". */
const FOIL_MARK = /\*[FE]\*|[([]foil[)\]]/i

export function parseFile(text: string): Row[] {
  // Dragon Shield tells Excel about the separator first.
  const lines = text.replace(/^\uFEFF/, '').trim().replace(/^"?sep=.?"?\r?\n/i, '')
  const header = lines.split(/\r?\n/, 1)[0]!
  const separator = [',', ';', '\t'].find((s) => header.includes(s))
  if (separator) {
    const [names, ...rows] = parseCsv(lines, separator)
    const keys = names!.map((name) => name.toLowerCase().replace(/[^a-z]/g, ''))
    const columnOf = (key: keyof typeof NAMES) =>
      NAMES[key].map((name) => keys.indexOf(name)).find((i) => i >= 0) ?? -1
    const [quantity, name, setCode, number, rarity, id, foil] = (['quantity', 'name', 'setCode', 'number', 'rarity', 'id', 'foil'] as const).map(columnOf)
    if (name! >= 0 || id! >= 0 || number! >= 0) {
      return rows.flatMap((row) => {
        const cell = (column: number) => row[column]?.trim() ?? ''
        const amount = cell(quantity!) ? Number.parseInt(cell(quantity!), 10) : 1
        const found = { name: cell(name!), setCode: cell(setCode!), number: cell(number!), rarity: cell(rarity!), id: cell(id!), foil: FOIL.test(cell(foil!)) }
        if (!(amount > 0) || !(found.name || found.id || found.number)) return []
        const where = found.number || found.setCode
        return [{ ...found, quantity: amount, text: `${amount}x ${found.name || found.id || where}${found.name && where ? ` (${where})` : ''}` }]
      })
    }
  }
  return lines.split(/\r?\n/).flatMap((line) => {
    const foil = FOIL_MARK.test(line)
    const text = line.replace(foil ? FOIL_MARK : '', '').trim()
    // "3x Sol Ring (C21) 263", "2 Dark Hole (SDK-022)"
    const [, quantity, name, setCode, number] = /^(?:(\d+)\s*[xX]?\s+)?(.+?)(?:\s+[([]([A-Za-z0-9-]+)[)\]](?:\s+(\S+))?.*)?$/.exec(text) ?? []
    return name && quantity !== '0'
      ? [{ text: line.trim(), quantity: Number(quantity ?? 1), name, setCode: setCode ?? '', number: number ?? '', rarity: '', id: '', foil }]
      : []
  })
}

function parseCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [[]]
  let cell = ''
  let isQuoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (isQuoted) {
      if (ch !== '"') cell += ch
      else if (text[i + 1] === '"') cell += text[++i]
      else isQuoted = false
    } else if (ch === '"' && cell === '') {
      isQuoted = true
    } else if (ch === separator || ch === '\n') {
      rows.at(-1)!.push(cell)
      cell = ''
      if (ch === '\n') rows.push([])
    } else if (ch !== '\r') {
      cell += ch
    }
  }
  rows.at(-1)!.push(cell)
  return rows
}

/** The cards that [rows] mean, each once, and the rows that do not say which printing of which card they are. */
export async function matchRows(game: Game, rows: Row[]) {
  const found = await (game === 'MTG' ? matchMagic(rows) : matchYugioh(rows))
  const matched = new Map<string, { card: CardRow; quantity: number; foilQuantity: number }>()
  const unknown: string[] = []
  rows.forEach((row, i) => {
    const card = found[i]
    if (!card) return unknown.push(row.text.slice(0, 200))
    const { quantity = 0, foilQuantity = 0 } = matched.get(card.id) ?? {}
    // A Yu-Gi-Oh! card is as shiny as its rarity says.
    const foil = game === 'MTG' && row.foil ? row.quantity : 0
    matched.set(card.id, { card, quantity: quantity + row.quantity, foilQuantity: foilQuantity + foil })
  })
  return { cards: [...matched.values()], unknown }
}

type Matches = (CardRow | undefined)[]

const chunk = <T>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

async function matchMagic(rows: Row[]): Promise<Matches> {
  const known = await getCards(rows.map((r) => r.id).filter((id) => id.startsWith('mtg:')))
  const found = rows.map((r) => known.get(r.id))
  const wanted = rows.flatMap<{ row: number; identifier: { id: string } | { set: string; name: string } | { set: string; collector_number: string } }>(({ name, setCode, number, id }, row) => {
    if (found[row]) return []
    const scryfallId = UUID.exec(id)?.[0]
    const set = setCode.toLowerCase()
    if (scryfallId) return [{ row, identifier: { id: scryfallId.toLowerCase() } }]
    if (set && number) return [{ row, identifier: { set, collector_number: plainNumber(number) } }]
    return set && name ? [{ row, identifier: { set, name: name.split(' // ')[0]! } }] : []
  })
  for (const [i, part] of chunk(wanted, 75).entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 100)) // Scryfall asks for 50–100 ms between requests
    const cards = await saveMagicCards(await upstream.fetchMtgCardsBy(part.map((w) => w.identifier)))
    for (const { row, identifier } of part) {
      const fits = (c: CardRow) =>
        'id' in identifier
          ? c.id.endsWith(`:${identifier.id}`)
          : c.setId === `mtg:${identifier.set}` &&
            ('name' in identifier ? nameKey(c.name) === nameKey(identifier.name) : plainNumber(c.collectorNumber) === identifier.collector_number)
      found[row] = cards.find(fits)
    }
  }
  return found
}

/** Cards are the same in every language, and we only know the English numbers: SDK-DE001 is SDK-EN001. */
const inEnglish = (number: string) => number.replace(/-(?:DE|FR|IT|SP|PT|EU)(?=[A-Z]*\d)/, '-EN')

async function matchYugioh(rows: Row[]): Promise<Matches> {
  const wanted = rows.map((r) => {
    // Many files have the whole number, SDK-001, as the set code.
    const number = (r.number || (/-.*\d/.test(r.setCode) ? r.setCode : '')).toUpperCase()
    return { ...r, number, setCode: (r.setCode || number).split('-')[0]!.toUpperCase() }
  })
  const pick = (row: (typeof wanted)[number], from: CardRow[]) => {
    const named = from.filter((c) => !row.name || nameKey(c.name) === nameKey(row.name))
    const numbered = [row.number, inEnglish(row.number)].map((n) => named.filter((c) => n && c.collectorNumber.toUpperCase() === n))
    const inSet = row.name && row.setCode ? named.filter((c) => c.setId === `ygo:${row.setCode}`) : []
    const choice = [...numbered, inSet].find((cards) => cards.length > 0) ?? []
    if (new Set(choice.map((c) => `${c.setId}|${nameKey(c.name)}`)).size !== 1) return undefined
    // Without a rarity that we know, the one whose id does not name one.
    return choice.find((c) => c.rarity.toLowerCase() === row.rarity.toLowerCase()) ?? choice.toSorted((a, b) => a.id.length - b.id.length)[0]
  }

  const numbers = [...new Set(wanted.flatMap((r) => (r.number ? [r.number, inEnglish(r.number)] : [])))]
  const [byId, byNumber] = await Promise.all([
    getCards(rows.map((r) => r.id).filter((id) => id.startsWith('ygo:'))),
    db
      .select()
      .from(cards)
      .where(and(eq(cards.game, 'YUGIOH'), sql`upper(${cards.collectorNumber}) = any(${sql.param(numbers)}::text[])`)),
  ])
  const group = (list: CardRow[], keyOf: (c: CardRow) => string) => {
    const groups = new Map<string, CardRow[]>()
    for (const c of list) groups.set(keyOf(c), [...(groups.get(keyOf(c)) ?? []), c])
    return groups
  }
  const numbered = group(byNumber, (c) => c.collectorNumber.toUpperCase())
  const found = wanted.map(
    (r) => byId.get(r.id) ?? pick(r, [r.number, inEnglish(r.number)].flatMap((n) => numbered.get(n) ?? [])),
  )

  const names = [...new Set(wanted.flatMap((r, i) => (!found[i] && r.name && r.setCode ? [r.name] : [])))]
  for (const part of chunk(names, 40)) {
    const printings = group(await saveYugiohPrintings(await upstream.fetchYugiohPrintings(...part)), (c) => nameKey(c.name))
    wanted.forEach((r, i) => (found[i] ??= pick(r, printings.get(nameKey(r.name)) ?? [])))
  }
  return found
}
