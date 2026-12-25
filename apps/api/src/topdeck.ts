import type { DeckSection } from './upstream.js'
import { UpstreamError } from './upstream.js'

/*
 * Reads the results of Magic tournaments from TopDeck.gg (https://topdeck.gg/docs/tournaments-v2).
 * It asks for a link to it wherever its results are shown, and allows five searches a minute.
 */

const SITE = 'https://topdeck.gg'
const DAYS = 30

/** By the name TopDeck.gg has for them. Results only count from tournaments of some size. */
export const FORMATS = [
  { id: 'EDH', name: 'Commander' },
  { id: 'Standard', name: 'Standard' },
  { id: 'Pioneer', name: 'Pioneer' },
  { id: 'Modern', name: 'Modern' },
  { id: 'Legacy', name: 'Legacy' },
  { id: 'Pauper', name: 'Pauper' },
]
const MIN_PLAYERS = 16

const apiKey = () => process.env.TOPDECK_API_KEY?.trim() ?? ''
/** Whether there is a real key; Vercel has "fill-me-in" until then. */
export const hasKey = () => !['', 'fill-me-in'].includes(apiKey())

// Fields are checked as they are used, as in upstream.ts.
type Json = any

async function getJson(path: string, body?: unknown): Promise<Json> {
  const url = `${SITE}/api/v2/tournaments${path}`
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: apiKey(), Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(45_000),
  })
  if (!res.ok) throw new UpstreamError(res.status, url)
  return res.json()
}

export type Result = {
  tournamentId: string
  playerId: string
  deck: string
  player: string
  tournament: string
  placement: string
  players: number
  startedAt: number
}

const placement = (rank: number) =>
  rank === 1 ? 'Winner' : rank === 2 ? '2nd' : `Top ${rank <= 4 ? 4 : rank <= 8 ? 8 : 16}`

/** The best quarter of a tournament at most, and no more than made its final rounds. */
const topPlaces = (players: number, topCut: unknown) =>
  Math.min(Number(topCut) || 8, 16, Math.max(1, Math.floor(players / 4)))

/** The top places in recent tournaments, newest first. Those whose deck is not known are left out. */
export async function fetchResults(format: string): Promise<{ since: string; results: Result[] }> {
  const start = Math.floor(Date.now() / 1000) - DAYS * 24 * 3600
  const query = { game: 'Magic: The Gathering', format, start, participantMin: MIN_PLAYERS, columns: ['name', 'id'] }
  const tournaments = await getJson('', query)
  if (!Array.isArray(tournaments)) throw new Error('TopDeck.gg sent no tournaments')
  const results = tournaments
    .filter((t: Json) => t.TID && Array.isArray(t.standings) && !t.isTeamEvent)
    .sort((a: Json, b: Json) => b.startDate - a.startDate)
    .flatMap((t: Json) =>
      t.standings.slice(0, topPlaces(t.standings.length, t.topCut)).flatMap((s: Json, i: number): Result[] => {
        const deck = s.leader || s.archetype
        if (!deck || !s.id) return []
        return [
          {
            tournamentId: String(t.TID),
            playerId: String(s.id),
            // Partners come as "A / B", and a slash would be trouble in addresses.
            deck: String(deck).replace(/\s*\/+\s*/g, ' + '),
            player: String(s.name ?? ''),
            tournament: String(t.tournamentName ?? ''),
            placement: placement(i + 1),
            players: t.standings.length,
            startedAt: Number(t.startDate),
          },
        ]
      }),
    )
  return { since: new Date(start * 1000).toISOString().slice(0, 10), results }
}

export type DeckLine = { section: DeckSection; name: string; quantity: number }

const SECTIONS: Record<string, DeckSection> = {
  commanders: 'commander',
  commander: 'commander',
  mainboard: 'main',
  main: 'main',
  deck: 'main',
  sideboard: 'side',
  companion: 'side',
}

/** The cards of a player's deck, or none when they gave only a link to it. */
export async function fetchDeck(tournamentId: string, playerId: string): Promise<DeckLine[]> {
  const found = await getJson(`/${encodeURIComponent(tournamentId)}/players/${encodeURIComponent(playerId)}`)
  const lines = fromObject(found?.deckObj)
  return lines.length > 0 ? lines : fromText(String(found?.decklist ?? ''))
}

const fromObject = (deck: Json): DeckLine[] =>
  Object.entries(deck ?? {}).flatMap(([title, cards]) => {
    const section = SECTIONS[title.toLowerCase()]
    if (!section || !cards) return []
    return Object.entries(cards as Record<string, Json>)
      .map(([name, card]) => ({ section, name, quantity: Number(card?.count) }))
      .filter((line) => line.quantity > 0)
  })

/** Lines such as "1 Sol Ring", below titles such as "~~Mainboard~~". */
function fromText(text: string): DeckLine[] {
  let section: DeckSection | undefined = 'main'
  // Some have the line breaks written out.
  return text.split(/\r?\n|\\n/).flatMap((raw): DeckLine[] => {
    const line = raw.trim()
    const title = /^~~(.+)~~$/.exec(line)?.[1]
    if (title) section = SECTIONS[title.trim().toLowerCase()]
    const [, quantity, name] = /^(\d+)x?\s+(.+)$/i.exec(line) ?? []
    return section && name && Number(quantity) > 0 ? [{ section, name, quantity: Number(quantity) }] : []
  })
}

export const tournamentUrl = (id: string) => `${SITE}/bracket/${encodeURIComponent(id)}`
