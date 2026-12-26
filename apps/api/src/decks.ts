import { and, desc, eq, not, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { isBlockedFor } from './blocks.js'
import { fetchByName, getCardsByName } from './catalog.js'
import { db } from './db.js'
import { ownedByName } from './lists.js'
import { withOwned } from './meta.js'
import { nameKey } from './names.js'
import { findPrices } from './prices.js'
import { FORMATS, isExtraDeckCard, problemsOf } from './rules.js'
import { decks, type Game, users } from './schema.js'

/*
 * Decks that users build. Like tournament decks they name cards of any version, so any copy counts as
 * owned. A public deck is open to everyone; the others only to their owner.
 */

const SECTIONS = ['commander', 'main', 'extra', 'side'] as const
export type Section = (typeof SECTIONS)[number]
export type DeckEntry = { section: Section; name: string; cardType: string; imageUrl: string | null; quantity: number }

const MOST_DECKS = 500
/** Different cards in one deck. */
const MOST_CARDS = 500
const MOST_COPIES = 250
/** Public decks of other people that are listed. */
const SHOWN = 100

export const deckSettings = z.object({
  name: z.string().trim().min(1, 'Give the deck a name.').max(80, 'Deck names have at most 80 characters.'),
  format: z.string().max(30),
  public: z.boolean(),
})
type Settings = z.infer<typeof deckSettings>

function checkFormat(game: Game, format: string) {
  if (!FORMATS[game].some((f) => f.id === format)) throw new HTTPException(400, { message: 'No such format.' })
}

type Line = { section: Section | null; name: string; quantity: number }

const HEADINGS: [RegExp, Section][] = [
  [/^commanders?$/, 'commander'],
  [/^(?:main|main ?deck|deck|mainboard)$/, 'main'],
  [/^extra(?: ?deck)?$/, 'extra'],
  [/^(?:side|side ?deck|sideboard)$/, 'side'],
]

/** Reads "3 Card Name" lines, below headings such as "Main deck" or "Sideboard" if there are any. */
export function parseDeck(text: string): Line[] {
  let section: Section | null = null
  return text.split(/\r?\n/).flatMap((raw): Line[] => {
    const line = raw.trim().replace(/^(?:\/\/|#)\s*/, '')
    const heading = line.toLowerCase().replace(/[:!]|\s*\(\d+\)|^=+|=+$/g, '').trim()
    if (!heading) return []
    const found = HEADINGS.find(([pattern]) => pattern.test(heading))
    if (found) {
      section = found[1]
      return []
    }
    const [, side, quantity, name = ''] = /^(SB:\s*)?(?:(\d+)\s*[xX]?\s+)?(.+)$/.exec(line) ?? []
    // "4 Lightning Bolt (2X2) 117", as Arena and Moxfield write it.
    const plain = name.replace(/\s+\([A-Za-z0-9]{2,6}\)(?:\s+\S+)?(?:\s+\*[FE]\*)?$/, '').trim()
    return plain && quantity !== '0' ? [{ section: side ? 'side' : section, name: plain.slice(0, 200), quantity: Math.min(MOST_COPIES, Number(quantity ?? 1)) }] : []
  })
}

/** The cards that [lines] name, once in each section, and the names nobody knows. */
async function findCards(game: Game, lines: Line[]): Promise<{ cards: DeckEntry[]; unknown: string[] }> {
  const names = [...new Map(lines.map((l) => [nameKey(l.name), l.name])).values()]
  const known = new Map<string, Omit<DeckEntry, 'section' | 'quantity'>>()
  const add = (found: { name: string; cardType: string; imageUrl: string | null }[]) => {
    for (const { name, cardType, imageUrl } of found) {
      if (!known.get(nameKey(name))?.imageUrl) known.set(nameKey(name), { name, cardType, imageUrl })
    }
  }
  add(await getCardsByName(game, names))
  const missing = names.filter((name) => !known.has(nameKey(name)))
  for (let i = 0; i < missing.length; i += 40) add(await fetchByName(game, missing.slice(i, i + 40)))
  const entries = new Map<string, DeckEntry>()
  const unknown: string[] = []
  for (const line of lines) {
    const card = known.get(nameKey(line.name))
    if (!card) {
      unknown.push(line.name)
      continue
    }
    const belongs = game === 'YUGIOH' && isExtraDeckCard(card) ? 'extra' : 'main'
    const section = line.section === null || line.section === 'main' ? belongs : line.section
    const same = entries.get(`${section} ${nameKey(card.name)}`)
    entries.set(`${section} ${nameKey(card.name)}`, { ...card, section, quantity: Math.min(MOST_COPIES, (same?.quantity ?? 0) + line.quantity) })
  }
  return { cards: [...entries.values()], unknown: [...new Set(unknown)] }
}

/** Makes a deck, empty or with the cards of [text] or [cards]. Returns the names in the text that no card has. */
export async function addDeck(userId: string, deck: Settings & { id: string; game: Game; text?: string; cards?: DeckEntry[] }): Promise<string[]> {
  const { id, game, text, cards: given, ...settings } = deck
  checkFormat(game, settings.format)
  if ((await db.$count(decks, eq(decks.userId, userId))) >= MOST_DECKS) throw new HTTPException(400, { message: 'You have too many decks. Delete some first.' })
  const { cards, unknown } = text ? await findCards(game, parseDeck(text)) : { cards: given ?? [], unknown: [] }
  if (cards.length > MOST_CARDS) throw new HTTPException(400, { message: 'That decklist is too long.' })
  await db.insert(decks).values({ id, userId, game, ...settings, cards }).onConflictDoNothing()
  return unknown
}

const notYours = () => new HTTPException(404, { message: 'You have no such deck.' })

export async function changeDeck(userId: string, id: string, settings: Partial<Settings>) {
  await db.transaction(async (tx) => {
    const [deck] = await tx.select().from(decks).where(and(eq(decks.id, id), eq(decks.userId, userId))).for('update')
    if (!deck) throw notYours()
    if (settings.format) checkFormat(deck.game, settings.format)
    await tx.update(decks).set({ ...settings, updatedAt: new Date() }).where(eq(decks.id, id))
  })
}

export async function deleteDeck(userId: string, id: string) {
  await db.delete(decks).where(and(eq(decks.id, id), eq(decks.userId, userId)))
}

/** Adds copies of a card to a section, or takes some away. Without a section it goes where it belongs. */
export async function changeDeckCard(userId: string, id: string, { section, name, delta }: { section: Section | null; name: string; delta: number }) {
  const [own] = await db.select({ game: decks.game }).from(decks).where(and(eq(decks.id, id), eq(decks.userId, userId)))
  if (!own) throw notYours()
  const { cards: [found] } = delta > 0 ? await findCards(own.game, [{ section, name, quantity: 1 }]) : { cards: [] }
  if (delta > 0 && !found) throw new HTTPException(404, { message: 'No such card.' })
  await db.transaction(async (tx) => {
    const [deck] = await tx.select().from(decks).where(eq(decks.id, id)).for('update')
    if (!deck) throw notYours()
    const isIt = (c: DeckEntry) => nameKey(c.name) === nameKey(name) && c.section === (found?.section ?? section ?? c.section)
    const existing = deck.cards.find(isIt)
    if (!existing && !found) return
    const quantity = Math.min(MOST_COPIES, Math.max(0, (existing?.quantity ?? 0) + delta))
    const entry = { ...(existing ?? found!), quantity }
    const cards = existing ? deck.cards.map((c) => (c === existing ? entry : c)).filter((c) => c.quantity > 0) : [...deck.cards, entry]
    if (cards.length > MOST_CARDS) throw new HTTPException(400, { message: 'This deck is full.' })
    await tx.update(decks).set({ cards, updatedAt: new Date() }).where(eq(decks.id, id))
  })
}

type Row = typeof decks.$inferSelect
const formatName = ({ game, format }: Pick<Row, 'game' | 'format'>) => FORMATS[game].find((f) => f.id === format)?.name ?? format

const summary = (deck: Row, owner: string, owned: Map<string, number>) => ({
  id: deck.id,
  name: deck.name,
  game: deck.game,
  format: deck.format,
  formatName: formatName(deck),
  public: deck.public,
  owner,
  cards: deck.cards.reduce((sum, c) => sum + c.quantity, 0),
  /** How many of them the viewer has. */
  owned: withOwned(deck.cards, owned).reduce((sum, c) => sum + c.owned, 0),
  imageUrl: (deck.cards.find((c) => c.section === 'commander') ?? deck.cards.find((c) => c.imageUrl))?.imageUrl ?? null,
  updatedAt: deck.updatedAt.getTime(),
})

/** The user's decks for a game, and the public ones of others, those changed last first. */
export async function listDecks(user: { id: string; username: string }, game: Game) {
  const [own, others, owned] = await Promise.all([
    db.select().from(decks).where(and(eq(decks.userId, user.id), eq(decks.game, game))).orderBy(desc(decks.updatedAt)),
    db
      .select({ deck: decks, owner: users.username })
      .from(decks)
      .innerJoin(users, eq(users.id, decks.userId))
      .where(and(eq(decks.public, true), eq(decks.game, game), sql`${users.id} <> ${user.id}`, sql`jsonb_array_length(${decks.cards}) > 0`, not(isBlockedFor(user.id))))
      .orderBy(desc(decks.updatedAt))
      .limit(SHOWN),
    ownedByName(user.id, game),
  ])
  return { own: own.map((d) => summary(d, user.username, owned)), community: others.map((d) => summary(d.deck, d.owner, owned)), formats: FORMATS[game] }
}

/** The public decks of somebody, for their page. */
export async function publicDecks(owner: { id: string; username: string }) {
  const rows = await db.select().from(decks).where(and(eq(decks.userId, owner.id), eq(decks.public, true))).orderBy(desc(decks.updatedAt)).limit(SHOWN)
  return rows.map((d) => summary(d, owner.username, new Map())).map(({ owned: _, ...deck }) => deck)
}

/** A deck [userId] may see: one of their own, or a public one. */
export async function findDeckOf(id: string, userId?: string) {
  if (!z.uuid().safeParse(id).success) return null
  const [row] = await db
    .select({ deck: decks, owner: users.username })
    .from(decks)
    .innerJoin(users, eq(users.id, decks.userId))
    .where(and(eq(decks.id, id), userId ? sql`(${decks.public} or ${decks.userId} = ${userId})` : eq(decks.public, true), userId ? not(isBlockedFor(userId)) : undefined))
  return row ?? null
}

/** Everything about a deck: its cards with what they cost and how many the viewer has, and whether it may be played. */
export async function openDeck(id: string, userId?: string) {
  const found = await findDeckOf(id, userId)
  if (!found) return null
  const { deck, owner } = found
  const cards = [...deck.cards].sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.name.localeCompare(b.name))
  const [owned, prices, problems] = await Promise.all([
    userId ? ownedByName(userId, deck.game) : new Map<string, number>(),
    findPrices(deck.game, cards.map(({ name }) => ({ cardId: null, name, foil: false }))),
    problemsOf(deck.game, deck.format, cards),
  ])
  const shown = withOwned(cards, owned).map((card, i) => ({ ...card, price: prices[i]! }))
  const cost = (copies: (card: (typeof shown)[number]) => number) =>
    Math.round(shown.reduce((sum, c) => sum + copies(c) * (c.price?.amount ?? 0), 0) * 100) / 100
  return {
    id: deck.id,
    name: deck.name,
    game: deck.game,
    format: deck.format,
    formatName: formatName(deck),
    public: deck.public,
    owner,
    mine: deck.userId === userId,
    formats: FORMATS[deck.game],
    cards: shown,
    /** In euros, each card in its cheapest version. */
    price: cost((c) => c.quantity),
    missingPrice: cost((c) => c.quantity - c.owned),
    problems,
  }
}
