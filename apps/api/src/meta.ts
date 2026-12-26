import { waitUntil } from '@vercel/functions'
import { and, eq, inArray, like, lt, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { db } from './db.js'
import { fetchByName, saveYugiohPrintings } from './catalog.js'
import { countBy, nameKey } from './names.js'
import { type CardRow, type Game, metaPages } from './schema.js'
import { search } from './search.js'
import * as topdeck from './topdeck.js'
import * as upstream from './upstream.js'

/*
 * The decks that do well in tournaments: from YGOPRODeck for Yu-Gi-Oh!, and for each format of Magic
 * from TopDeck.gg. What belongs to Magic has a name that begins with "mtg:". Everything is read at most once
 * a day and kept, so that there is something to show when it cannot be read again.
 */

const DAY = 24 * 3600_000
/** The ranking is renewed by the daily cron job, which does not run at exactly the same time each day. */
const RANKING_AGE = DAY + 2 * 3600_000

export type Ranking = Awaited<ReturnType<typeof upstream.fetchTopArchetypes>>
export type MetaDeck = Awaited<ReturnType<typeof upstream.fetchArchetypeDecks>>[number]
/** With one of the printings of the card, if there are any yet. */
export type MetaCard = upstream.MetaCard & { card: CardRow | null }

async function saved<T>(key: string) {
  const [row] = await db.select().from(metaPages).where(eq(metaPages.key, key))
  return row && { data: row.data as T, age: Date.now() - row.fetchedAt.getTime() }
}

async function renew<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  const data = await fetch()
  const row = { data, fetchedAt: new Date() }
  await db.insert(metaPages).values({ key, ...row }).onConflictDoUpdate({ target: metaPages.key, set: row })
  return data
}

/** What is saved under [key]. When that is older than [maxAge], it is renewed for the next time. */
export async function page<T>(key: string, maxAge: number, fetch: () => Promise<T>): Promise<T> {
  const found = await saved<T>(key)
  if (!found) return renew(key, fetch)
  if (found.age > maxAge) {
    waitUntil(renew(key, fetch).catch((err) => console.error('Tournament decks:', err)))
  }
  return found.data
}

export const refreshRanking = () => renew('ranking', () => upstream.fetchTopArchetypes())

/** The archetypes by their number of top places since the current format began. */
export const ranking = () => page<Ranking>('ranking', RANKING_AGE, () => upstream.fetchTopArchetypes())

/** Recent tournament decks of an archetype in the ranking, or null when it is not in there. */
export async function archetypeDecks(archetype: string): Promise<MetaDeck[] | null> {
  if (archetype.startsWith(MAGIC)) return magicArchetypeDecks(archetype)
  const key = `archetype:${archetype}`
  const { since, archetypes } = await ranking()
  // One that has just left the ranking may still be open somewhere.
  if (!archetypes.some((a) => a.name === archetype)) return (await saved<MetaDeck[]>(key))?.data ?? null
  return page(key, DAY, () => upstream.fetchArchetypeDecks(archetype, since))
}

// --- All decks, to filter and sort ---

/**
 * The days on which a new Forbidden & Limited List of the TCG came into force, the latest first. Nothing we
 * read from has them, so a new list has to be added here (https://www.yugioh-card.com/en/limited/).
 */
const BANLIST_DAYS = ['2026-10-19', '2026-09-21', '2026-05-18', '2026-02-02']
const dayBefore = (day: string) => new Date(Date.parse(day) - DAY).toISOString().slice(0, 10)
export const BANLISTS = BANLIST_DAYS.map((since, i) => ({ since, until: i === 0 ? null : dayBefore(BANLIST_DAYS[i - 1]!) }))
type Banlist = (typeof BANLISTS)[number]

export const DECK_SORTS = ['new', 'place', 'players'] as const
export type DeckQuery = {
  /** Of Magic; without one, the decks are those of Yu-Gi-Oh!. */
  format?: string
  /** The day a banlist came into force. Without one, the decks are from the current format. */
  banlist?: string
  /** By its id, as in archetypeDecks. */
  archetype?: string
  q: string
  /** The worst place to include: 1 leaves only the winners. */
  top?: number
  days?: number
  sort: (typeof DECK_SORTS)[number]
  offset: number
}
const DECKS_AT_ONCE = 60

type Listed = MetaDeck & { archetype: string; archetypeName: string; day: string }
/** [isComplete] is false when some decks could not be read this time. */
type Found = { decks: Listed[]; pictures: Map<string, string | null>; isComplete: boolean }

const UNITS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 }
/** The day of "2 weeks ago", as far as that says, or of "20 December". */
export function dayOf(played: string, readAt: Date): string {
  const [, count, unit = ''] = /^(\d+) ([a-z]+?)s? ago$/.exec(played) ?? []
  let time = readAt.getTime() - Number(count ?? 0) * (UNITS[unit] ?? 0) * DAY
  if (/^\d+ [A-Z]/.test(played)) {
    const named = Date.parse(`${played} ${readAt.getUTCFullYear()} UTC`)
    time = named > readAt.getTime() ? Date.parse(`${played} ${readAt.getUTCFullYear() - 1} UTC`) : named
  }
  return new Date(time).toISOString().slice(0, 10)
}

/** "Winner" is 1, "Runner-Up" 2 and "Top 8" 8. */
export function placeOf(placement: string): number {
  if (/^winner$/i.test(placement)) return 1
  if (/^(runner-up|2nd)$/i.test(placement)) return 2
  return Number(/^top (\d+)$/i.exec(placement)?.[1] ?? 9999)
}

/** The tournament decks that fit [query], and how often each archetype is among them. Null for what does not exist. */
export async function deckResults(query: DeckQuery) {
  const banlist = query.banlist === undefined ? null : BANLISTS.find((b) => b.since === query.banlist)
  if (banlist === undefined || (query.format && banlist)) return null
  const found = await (query.format ? allMagicDecks(query.format) : allYugiohDecks(banlist, query.archetype))
  if (!found) return null
  const since = query.days && new Date(Date.now() - query.days * DAY).toISOString().slice(0, 10)
  const fitting = found.decks.filter(
    (d) =>
      (!query.archetype || d.archetype === query.archetype) &&
      (!query.top || placeOf(d.placement) <= query.top) &&
      (!since || d.day >= since),
  )
  const matching = query.q ? search(fitting, query.q, (d) => [d.name, d.archetypeName, d.player, d.tournament]) : fitting
  const byDay = (a: Listed, b: Listed) => b.day.localeCompare(a.day)
  const decks = matching.toSorted(
    {
      new: byDay,
      place: (a: Listed, b: Listed) => placeOf(a.placement) - placeOf(b.placement) || byDay(a, b),
      players: (a: Listed, b: Listed) => (b.players ?? 0) - (a.players ?? 0) || placeOf(a.placement) - placeOf(b.placement) || byDay(a, b),
    }[query.sort],
  )
  const archetypes = [...Map.groupBy(fitting, (d) => d.archetypeName)]
    .map(([name, decks]) => ({ name, decks: decks.length, imageUrl: found.pictures.get(name) ?? null }))
    .sort((a, b) => b.decks - a.decks)
  return {
    /** All that fit, whatever is searched for. */
    total: fitting.length,
    archetypes,
    matching: decks.length,
    decks: decks.slice(query.offset, query.offset + DECKS_AT_ONCE).map(({ day: _, ...deck }) => deck),
    isComplete: found.isComplete,
  }
}

const picturesOf = ({ archetypes }: Ranking) => new Map(archetypes.map((a) => [a.name, a.imageUrl]))

/** At once from as many as a person would open; YGOPRODeck has no way to ask for all. */
const READERS = 6

async function allYugiohDecks(banlist: Banlist | null, only?: string): Promise<Found> {
  const top = await (banlist
    ? page(`ranking@${banlist.since}`, banlist.until ? Infinity : RANKING_AGE, () => upstream.fetchTopArchetypes(banlist))
    : ranking()
  ).catch(unreadable)
  const names = only === undefined ? top.archetypes.map((a) => a.name) : [only]
  const keyOf = (name: string) => (banlist ? `archetype:${name}@${banlist.since}` : `archetype:${name}`)
  const rows = await db.select().from(metaPages).where(inArray(metaPages.key, names.map(keyOf)))
  const byKey = new Map(rows.map((row) => [row.key, { decks: row.data as MetaDeck[], readAt: row.fetchedAt }]))

  const ranked = new Set(top.archetypes.map((a) => a.name))
  const read = async (wanted: string[]) => {
    const left = wanted.filter((name) => ranked.has(name))
    const failures: unknown[] = []
    await Promise.all(
      Array.from({ length: READERS }, async () => {
        for (let name = left.shift(); name !== undefined; name = left.shift()) {
          try {
            const decks = await renew(keyOf(name), () => upstream.fetchArchetypeDecks(name!, banlist?.since ?? top.since, banlist?.until))
            byKey.set(keyOf(name), { decks, readAt: new Date() })
          } catch (err) {
            failures.push(err)
          }
        }
      }),
    )
    if (failures.length > 0) console.error('Tournament decks:', failures.length, 'archetypes could not be read:', failures[0])
    return failures
  }
  const failures = await read(names.filter((name) => !byKey.has(keyOf(name))))
  if (failures.length > 0 && byKey.size === 0) unreadable(failures[0])
  // The results of a list that is over do not change.
  if (!banlist?.until) {
    const old = names.filter((name) => Date.now() - (byKey.get(keyOf(name))?.readAt.getTime() ?? Infinity) > DAY)
    if (old.length > 0) waitUntil(read(old))
  }
  return {
    decks: names.flatMap((name) => {
      const { decks, readAt } = byKey.get(keyOf(name)) ?? { decks: [], readAt: new Date() }
      return decks.map((deck) => ({ ...deck, archetype: name, archetypeName: name, day: dayOf(deck.played, readAt) }))
    }),
    pictures: picturesOf(top),
    isComplete: failures.length === 0,
  }
}

function unreadable(err: unknown): never {
  console.error('Tournament decks:', err)
  throw new HTTPException(502, { message: 'The results could not be read from YGOPRODeck. Please try again later.' })
}

async function allMagicDecks(format: string): Promise<Found | null> {
  const top = await magicRanking(format)
  if (!top) return null
  const found = await saved<Record<string, MetaDeck[]>>(decksKey(format))
  const readAt = new Date(Date.now() - (found?.age ?? 0))
  return {
    decks: Object.entries(found?.data ?? {}).flatMap(([name, decks]) =>
      decks.map((deck) => ({ ...deck, archetype: `${MAGIC}${format}:${name}`, archetypeName: name, day: dayOf(deck.played, readAt) })),
    ),
    pictures: picturesOf(top),
    isComplete: true,
  }
}

/** A tournament deck with its cards, or null when it is not one of those listed. */
export async function findMetaDeck(id: string) {
  const key = `deck:${id}`
  const known = await saved<MetaDeck & { cards: MetaCard[] }>(key)
  if (known) return { ...known.data, url: deckUrl(id) }
  if (id.startsWith(MAGIC)) return findMagicDeck(id)
  const [list] = await db
    .select()
    .from(metaPages)
    .where(sql`${metaPages.key} like 'archetype:%' and ${metaPages.data} @> ${JSON.stringify([{ id }])}::jsonb`)
    .limit(1)
  const deck = (list?.data as MetaDeck[] | undefined)?.find((d) => d.id === id)
  if (!deck) return null
  // A decklist from a tournament does not change.
  const full = await renew(key, async () => {
    const { cards, printings } = await upstream.fetchDeckCards(id)
    const byName = new Map((await saveYugiohPrintings(printings)).map((card) => [card.name, card]))
    return { ...deck, cards: cards.map((c): MetaCard => ({ ...c, card: byName.get(c.name) ?? null })) }
  }).catch((err) => {
    console.error('Tournament decks:', err)
    throw new HTTPException(502, { message: 'This decklist could not be read from YGOPRODeck. Please try again later.' })
  })
  return { ...full, url: deckUrl(id) }
}

// --- Magic ---

const MAGIC = 'mtg:'
/** Enough to see what is played; the total still counts the others. */
const MAX_ARCHETYPES = 100
const MAX_DECKS = 200

export const gameOfDeck = (id: string): Game => (id.startsWith(MAGIC) ? 'MTG' : 'YUGIOH')

/** The page with a deck, or for Magic with its tournament. The id of a Magic deck is `mtg:EDH:<tournament>:<player>`. */
function deckUrl(id: string) {
  if (!id.startsWith(MAGIC)) return upstream.deckUrl(id)
  return topdeck.tournamentUrl(id.split(':')[2]!)
}

/** The formats of Magic there are tournament decks for: none without a key for TopDeck.gg. */
export const magicFormats = () => (topdeck.hasKey() ? topdeck.FORMATS : [])

const decksKey = (format: string) => `${MAGIC}${format}:decks`

/** The decks by their number of top places in recent tournaments, or null for an unknown format. */
export async function magicRanking(format: string): Promise<Ranking | null> {
  if (!magicFormats().some((f) => f.id === format)) return null
  return page(`${MAGIC}${format}`, DAY, () => readFormat(format)).catch((err) => {
    console.error('Tournament decks:', err)
    throw new HTTPException(502, { message: 'The results could not be read from TopDeck.gg. Please try again in a minute.' })
  })
}

async function readFormat(format: string): Promise<Ranking> {
  const { since, results } = await topdeck.fetchResults(format)
  const ranked = [...Map.groupBy(results, (r) => r.deck)].sort((a, b) => b[1].length - a[1].length).slice(0, MAX_ARCHETYPES)
  const decks = ranked.map(([name, found]): [string, MetaDeck[]] => [
    name,
    found.slice(0, MAX_DECKS).map((r) => ({
      id: `${MAGIC}${format}:${r.tournamentId}:${r.playerId}`,
      name,
      player: r.player,
      tournament: r.tournament,
      placement: r.placement,
      players: r.players,
      played: new Date(r.startedAt * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }),
    })),
  ])
  const pictures = format === 'EDH' ? await commanderPictures(ranked.map(([name]) => name)) : new Map<string, string>()
  await renew(decksKey(format), async () => Object.fromEntries(decks))
  // Decks that nobody opened for long; the names of players should not stay forever.
  await db
    .delete(metaPages)
    .where(and(like(metaPages.key, `deck:${MAGIC}%`), lt(metaPages.fetchedAt, new Date(Date.now() - 60 * DAY))))
  return {
    since,
    total: results.length,
    archetypes: ranked.map(([name, found]) => ({
      name,
      decks: found.length,
      imageUrl: pictures.get(nameKey(firstCommander(name))) ?? null,
    })),
  }
}

const firstCommander = (name: string) => name.split(' + ')[0]!

async function commanderPictures(names: string[]) {
  const cards = await magicCards(names.map(firstCommander)).catch((err) => {
    console.error('Pictures of commanders:', err)
    return []
  })
  return new Map(cards.flatMap((c) => (c.imageUrl ? [[nameKey(c.name), c.imageUrl]] : [])))
}

/** One printing of each card. */
async function magicCards(names: string[]): Promise<CardRow[]> {
  const unique = [...new Set(names)]
  const found: CardRow[] = []
  // Scryfall takes up to 75 at a time.
  for (let i = 0; i < unique.length; i += 75) found.push(...(await fetchByName('MTG', unique.slice(i, i + 75))))
  return found
}

/** [archetype] is `mtg:EDH:<name>`. */
async function magicArchetypeDecks(archetype: string): Promise<MetaDeck[] | null> {
  const [, format = '', ...name] = archetype.split(':')
  if (!(await magicRanking(format))) return null
  const decks = await saved<Record<string, MetaDeck[]>>(decksKey(format))
  return decks?.data[name.join(':')] ?? null
}

async function findMagicDeck(id: string) {
  const [, format = '', tournament = '', player = ''] = id.split(':')
  const decks = await saved<Record<string, MetaDeck[]>>(decksKey(format))
  const deck = Object.values(decks?.data ?? {}).flat().find((d) => d.id === id)
  if (!deck) return null
  const lines = await readFromTopDeck(() => topdeck.fetchDeck(tournament, player))
  if (lines.length === 0) throw new HTTPException(404, { message: 'This player has not published a full decklist.' })
  const full = await readFromTopDeck(() =>
    renew(`deck:${id}`, async () => {
      const byName = new Map((await magicCards(lines.map((l) => l.name))).map((card) => [nameKey(card.name), card]))
      const cards = lines.map(({ section, name, quantity }): MetaCard => {
        const card = byName.get(nameKey(name)) ?? null
        return { section, name: card?.name ?? name, cardType: card?.cardType ?? '', imageUrl: card?.imageUrl ?? null, quantity, card }
      })
      return { ...deck, cards }
    }),
  )
  return { ...full, url: deckUrl(id) }
}

const readFromTopDeck = <T>(read: () => Promise<T>) =>
  read().catch((err) => {
    console.error('Tournament decks:', err)
    throw new HTTPException(502, { message: 'This decklist could not be read from TopDeck.gg. Please try again later.' })
  })

/**
 * Hands out the owned copies of each card, of any version, over the places it has in a deck. The
 * Android app does the same in MetaDecks.kt.
 */
export function withOwned<T extends { name: string; quantity: number }>(cards: T[], owned: Map<string, number>) {
  const left = new Map(owned)
  return cards.map((card) => {
    const name = nameKey(card.name)
    const have = Math.min(card.quantity, left.get(name) ?? 0)
    left.set(name, (left.get(name) ?? 0) - have)
    return { ...card, owned: have }
  })
}

/** The cards for a list made from a deck, one entry for all places a card has in it. */
export function listFromDeck(cards: Pick<MetaCard, 'name' | 'quantity'>[]) {
  const totals = countBy(cards, (c) => c.name, (c) => c.quantity)
  const names = new Map(cards.map((c) => [nameKey(c.name), c.name]))
  return [...totals].map(([key, quantity]) => ({ name: names.get(key)!, quantity }))
}
