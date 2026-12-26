import { yugiohBox, yugiohPreconType } from './categories.js'
import { ownPicture } from './pictures.js'
import type { MagicPrice, Product } from './cardmarket.js'
import type { MagicRules } from './rules.js'
import type { CardRow, Game } from './schema.js'

/*
 * Reads the public card databases: Scryfall and MTGJSON for Magic, YGOPRODeck for Yu-Gi-Oh!, and
 * Cardmarket's product list.
 * Ids must stay exactly as they are here: users' collections refer to cards by them, including
 * collections built by app versions that read these databases directly.
 */

export type NewSet = {
  id: string
  game: Game
  code: string
  name: string
  releaseDate: string
  officialCount: number
  setType: string
  iconUrl: string | null
  /** The names of everything under this code. */
  products?: string[]
}
export type NewPrecon = {
  id: string
  game: Game
  name: string
  category: string
  releaseYear: number
  setCode: string
  description: string
  deckFileName: string | null
}
export type DeckCard = { card: CardRow; quantity: number }

// Upstream JSON is loosely typed and occasionally incomplete, so fields are checked as they are used.
type Json = any

export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`Card database request failed (${status}) for ${url}`)
  }
}

async function request(url: string, accept: string, body?: unknown): Promise<Response> {
  const form = body instanceof URLSearchParams
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      'User-Agent': 'Banishd/2.0',
      Accept: accept,
      ...(body && !form ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new UpstreamError(res.status, url)
  return res
}

/** Posts [body] if there is one, as a form if it is one. */
const getJson = async (url: string, body?: unknown): Promise<Json> =>
  (await request(url, 'application/json', body)).json()

/** Like getJson, but the upstream's "nothing matched" (400 or 404) is null rather than an error. */
async function findJson(url: string): Promise<Json | null> {
  try {
    return await getJson(url)
  } catch (err) {
    if (err instanceof UpstreamError && (err.status === 400 || err.status === 404)) return null
    throw err
  }
}

const isReleased = (date: unknown): date is string =>
  typeof date === 'string' && date.length >= 10 && date.slice(0, 10) <= new Date().toISOString().slice(0, 10)

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const decodeHtmlEntities = (raw: string) =>
  raw
    .replaceAll('&apos;', "'")
    .replaceAll('&#039;', "'")
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

// --- Magic: The Gathering ---

export async function fetchMtgSets(): Promise<NewSet[]> {
  const { data } = await getJson('https://api.scryfall.com/sets')
  return data
    .filter((s: Json) => !s.digital && s.card_count > 0 && isReleased(s.released_at))
    .map((s: Json) => ({
      id: `mtg:${s.code.toLowerCase()}`,
      game: 'MTG',
      code: s.code.toUpperCase(),
      name: s.name,
      releaseDate: s.released_at,
      officialCount: s.card_count,
      setType: s.set_type ?? 'expansion',
      iconUrl: s.icon_svg_uri ?? null,
    }))
}

export async function fetchMtgPrecons(): Promise<NewPrecon[]> {
  const { data } = await getJson('https://mtgjson.com/api/v5/DeckList.json')
  return data
    .filter((d: Json) => d.fileName && d.name && d.code && isReleased(d.releaseDate) && !/arena|mtgo/i.test(d.type ?? ''))
    .map((d: Json) => {
      const type = d.type ?? 'Precon Deck'
      const code = d.code.toUpperCase()
      return {
        id: `precon:mtg:deck:${d.fileName}`,
        game: 'MTG',
        name: d.name,
        category: type,
        releaseYear: Number(d.releaseDate.slice(0, 4)),
        setCode: code,
        description: `Official Magic: The Gathering ${type} (${code} • ${d.releaseDate}).`,
        deckFileName: d.fileName,
      }
    })
}

function mtgStats(manaCost?: string, power?: string, toughness?: string): string {
  const body = power != null && toughness != null ? `${power}/${toughness}` : ''
  return [manaCost, body].filter(Boolean).join(' • ')
}

export function parseScryfallCard(c: Json, setCode: string): CardRow {
  const face = c.card_faces?.[0]
  const code = setCode.toLowerCase()
  return {
    id: `mtg:${code}:${c.id}`,
    setId: `mtg:${code}`,
    game: 'MTG',
    name: c.name,
    collectorNumber: (c.collector_number ?? '').padStart(3, '0'),
    rarity: capitalize(c.rarity ?? 'common'),
    cardType: c.type_line ?? 'Card',
    manaOrStats: mtgStats(c.mana_cost, c.power, c.toughness),
    description: c.oracle_text ?? face?.oracle_text ?? '',
    imageUrl: c.image_uris?.normal ?? c.image_uris?.small ?? face?.image_uris?.normal ?? null,
    product: null,
    copies: 1,
  }
}

async function searchScryfall(query: string, order: string, maxPages: number): Promise<Json[]> {
  const params = new URLSearchParams({ q: query, unique: 'prints', order })
  let url: string | null = `https://api.scryfall.com/cards/search?${params}`
  const found: Json[] = []
  for (let page = 0; url && page < maxPages; page++) {
    if (page > 0) await new Promise((r) => setTimeout(r, 100)) // Scryfall asks for 50–100 ms between requests
    const root: Json = await findJson(url)
    if (!root) break
    found.push(...root.data)
    url = root.has_more ? root.next_page : null
  }
  return found
}

export async function fetchMtgCards(setCode: string, query = `set:${setCode.toLowerCase()}`): Promise<CardRow[]> {
  return (await searchScryfall(query, 'set', 10)).map((c) => parseScryfallCard(c, setCode))
}

export async function fetchMtgPrintings(name: string): Promise<CardRow[]> {
  const found = await searchScryfall(`!"${name.replaceAll('"', '')}" include:extras`, 'released', 4)
  return found.map((c) => parseScryfallCard(c, c.set))
}

export function parseMtgjsonDeck(deck: Json, fallbackSetCode: string): DeckCard[] {
  const byId = new Map<string, DeckCard>()
  for (const c of [...(deck.commander ?? []), ...(deck.mainBoard ?? []), ...(deck.sideBoard ?? [])]) {
    const code = (c.setCode ?? fallbackSetCode).toLowerCase()
    const scryfallId = c.identifiers?.scryfallId
    const id = `mtg:${code}:${scryfallId ?? c.uuid}`
    const quantity = Math.max(1, c.count ?? 1)
    const existing = byId.get(id)
    if (existing) {
      existing.quantity += quantity
      continue
    }
    byId.set(id, {
      quantity,
      card: {
        id,
        setId: `mtg:${code}`,
        game: 'MTG',
        name: c.name,
        collectorNumber: (c.number ?? '').padStart(3, '0'),
        rarity: capitalize(c.rarity ?? 'common'),
        cardType: c.type ?? 'Card',
        manaOrStats: mtgStats(c.manaCost, c.power, c.toughness),
        description: c.text ?? '',
        imageUrl: scryfallId
          ? `https://api.scryfall.com/cards/${scryfallId}?format=image&version=normal`
          : `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(c.name)}&set=${code}&format=image&version=normal`,
        product: null,
        copies: 1,
      },
    })
  }
  return [...byId.values()]
}

export async function fetchMtgDeck(fileName: string, setCode: string): Promise<DeckCard[]> {
  const { data } = await getJson(`https://mtgjson.com/api/v5/decks/${encodeURIComponent(fileName)}.json`)
  return parseMtgjsonDeck(data, setCode)
}

/** Names matching what was typed, led by Scryfall's typo-tolerant best guess. */
export async function searchMtgNames(query: string): Promise<string[]> {
  const q = encodeURIComponent(query)
  const [autocomplete, fuzzy] = await Promise.all([
    findJson(`https://api.scryfall.com/cards/autocomplete?q=${q}`),
    findJson(`https://api.scryfall.com/cards/named?fuzzy=${q}`),
  ])
  return [...new Set<string>([...(fuzzy ? [fuzzy.name] : []), ...(autocomplete?.data ?? [])])]
}

/** The Cardmarket product of a card and its price in euros, null when Cardmarket does not have it. */
export async function fetchMtgProduct(scryfallId: string): Promise<{ id: number; price: number | null } | null> {
  const c = await findJson(`https://api.scryfall.com/cards/${encodeURIComponent(scryfallId)}`)
  const price = Number(c?.prices?.eur ?? c?.prices?.eur_foil)
  return c?.cardmarket_id ? { id: c.cardmarket_id, price: price || null } : null
}

/** The Cardmarket products of up to 75 cards by Scryfall id, null for those it does not have. */
export async function fetchMtgProductIds(scryfallIds: string[]): Promise<Map<string, number | null>> {
  const { data } = await getJson('https://api.scryfall.com/cards/collection', {
    identifiers: scryfallIds.map((id) => ({ id })),
  })
  const found = new Map<string, number>(data.map((c: Json) => [c.id, c.cardmarket_id]))
  return new Map(scryfallIds.map((id) => [id, found.get(id) ?? null]))
}

/** Up to 75 cards. Those that do not exist are left out. */
export async function fetchMtgCardsBy(identifiers: Record<string, string>[]): Promise<CardRow[]> {
  const { data } = await getJson('https://api.scryfall.com/cards/collection', { identifiers })
  return data.map((c: Json) => parseScryfallCard(c, c.set))
}

/** One printing of each of up to 75 cards. Double-faced cards are found by their front face. */
export const fetchMtgCardsByName = (names: string[]) =>
  fetchMtgCardsBy(names.map((name) => ({ name: name.split(' // ')[0]! })))

/** Where up to 75 cards may be played. Those that do not exist are left out. */
export async function fetchMtgRules(names: string[]): Promise<{ name: string; rules: MagicRules }[]> {
  const identifiers = names.map((name) => ({ name: name.split(' // ')[0]! }))
  const { data } = await getJson('https://api.scryfall.com/cards/collection', { identifiers })
  return data.map((c: Json) => {
    const text = [c.oracle_text, ...(c.card_faces ?? []).map((f: Json) => f.oracle_text)].filter(Boolean).join('\n')
    return {
      name: c.name,
      rules: {
        legalities: c.legalities ?? {},
        colors: c.color_identity ?? [],
        any: /\bBasic\b/.test(c.type_line ?? '') || /deck can have any number of cards named/i.test(text),
      },
    }
  })
}

export async function fetchMtgNames(): Promise<string[]> {
  return (await getJson('https://api.scryfall.com/catalog/card-names')).data
}

// --- Yu-Gi-Oh! ---

const YGO = 'https://db.ygoprodeck.com/api/v7'

/** Better known by its other name, which is the English one. */
const isPortuguese = (setName: string) => setName.endsWith('(POR)')

export function parseYugiohSets(data: Json[]): { sets: NewSet[]; precons: NewPrecon[] } {
  const sets = new Map<string, NewSet>()
  const mainCounts = new Map<string, number>()
  const precons = new Map<string, NewPrecon>()
  for (const s of data) {
    if (!s.set_name || !s.set_code || !(s.num_of_cards > 0) || !isReleased(s.tcg_date)) continue
    const name = decodeHtmlEntities(s.set_name)
    const code = s.set_code.toUpperCase()
    const id = `ygo:${code}`
    const preconType = yugiohPreconType(name)
    const setType =
      preconType ?? (/speed duel/i.test(name) ? 'Speed Duel' : /tin/i.test(name) ? 'Tin' : 'Booster Set')
    // Reprints and promos can share a code with the original set. The biggest product is the set.
    const known = sets.get(id)
    const products = [...(known?.products ?? []), name]
    const officialCount = (known?.officialCount ?? 0) + s.num_of_cards
    const size = isPortuguese(name) ? 0.5 : s.num_of_cards
    if (known && size <= mainCounts.get(id)!) {
      sets.set(id, { ...known, products, officialCount })
    } else {
      mainCounts.set(id, size)
      sets.set(id, {
        id,
        game: 'YUGIOH',
        code,
        name,
        releaseDate: s.tcg_date,
        officialCount,
        setType,
        iconUrl: null,
        products,
      })
    }
    const product = preconType ?? (yugiohBox(name) && 'Box Set')
    if (product && !precons.has(code)) {
      precons.set(code, {
        id: `precon:ygo:set:${code}`,
        game: 'YUGIOH',
        name,
        category: product,
        releaseYear: Number(s.tcg_date.slice(0, 4)),
        setCode: code,
        description:
          `Official Yu-Gi-Oh! ${product} (${s.num_of_cards} cards).` +
          (isSpeedDuelBox(name) ? ' The Secret Rares that differ from box to box are not included.' : ''),
        deckFileName: null,
      })
    }
  }
  return { sets: [...sets.values()], precons: [...precons.values()] }
}

export const fetchYugiohSets = async () => parseYugiohSets(await getJson(`${YGO}/cardsets.php`))

/** These have some Secret Rares at random, of cards that are in the box as Commons too. */
export const isSpeedDuelBox = (setName: string) => /^speed duel/i.test(setName) && yugiohBox(setName) !== undefined

function parseYugiohCard(c: Json) {
  const line = [c.atk != null && `ATK ${c.atk}`, c.def != null && `DEF ${c.def}`].filter(Boolean).join(' / ')
  const image = c.card_images?.[0]
  return {
    game: 'YUGIOH' as const,
    name: c.name as string,
    cardType: (c.type ?? 'Card') as string,
    manaOrStats: [line, c.level != null && `LV ${c.level}`].filter(Boolean).join(' • '),
    description: (c.desc ?? '') as string,
    imageUrl: ownPicture(image?.image_url_small ?? image?.image_url ?? null),
  }
}

/** Not rarities, but notes and numbers of copies that ended up in their place. */
const NOT_A_RARITY = /^(?:\d+|new|new artwork|reprint|force-.*|.* debut)$/i

type Version = { number: string; rarity: string; copies: number }

/** The printings of a card in one set: one of each rarity, because that is how they differ in what they cost. */
function oneOfEachRarity(printings: Json[], setName: string): Version[] {
  const found = new Map<string, Version>()
  for (const version of yugiohPreconType(setName) ? versionsInDeck(printings, setName) : versionsInSet(printings, setName)) {
    const key = version.rarity.toLowerCase()
    const same = found.get(key)
    found.set(key, same ? { ...same, copies: same.copies + version.copies } : version)
  }
  const box = yugiohBox(setName)
  const all = [...found.values()]
  const real = all.filter(({ rarity }) => !NOT_A_RARITY.test(rarity))
  // A short print is a common card of which there are fewer.
  const distinct = real.filter(({ rarity }) => !(found.has('common') && /short print$/i.test(rarity)))
  return (distinct.length > 0 ? distinct : all.slice(0, 1)).map((v) => {
    if (yugiohPreconType(setName)) return v
    // The commons of a Speed Duel box have a number for each deck they are in.
    return { ...v, copies: box?.copies?.[v.number] ?? (isSpeedDuelBox(setName) && v.rarity === 'Common' ? v.copies : 1) }
  })
}

const rarityOf = ({ set_rarity }: Json): string => (set_rarity || 'Common').replace(/^PL/, 'Pl')

/** The English number first, if there is one. */
function versionsInSet(printings: Json[], setName: string): Version[] {
  const isForeign = ({ set_code }: Json) => /-PT/.test(set_code ?? '')
  const versions = printings
    .toSorted((a, b) => Number(isForeign(a)) - Number(isForeign(b)))
    .map((p) => ({ number: p.set_code, rarity: rarityOf(p), copies: 1 }))
  // The new cards of the Kaiba set, which are as rare as the others.
  if (/ultimate kaiba set$/i.test(setName)) return versions.map((v) => (v.rarity === 'New' ? { ...v, rarity: 'Ultra Rare' } : v))
  return HAS_EXTENDED_ART.test(setName) ? withExtendedArt(versions) : versions
}

const HAS_EXTENDED_ART = /^Magnificent (?:Maestros|Monsters)$/i

/** These sets have Ultra Rares with a larger picture too. YGOPRODeck lists them as "New", or under a number of their own. */
function withExtendedArt(versions: Version[]): Version[] {
  const isUltra = (v: Version) => v.rarity === 'Ultra Rare'
  const [normal] = versions.filter(isUltra).map((v) => v.number).sort()
  return versions.map((v) =>
    v.rarity === 'New' || (isUltra(v) && v.number !== normal) ? { ...v, rarity: 'Extended Art Ultra Rare' } : v,
  )
}

/**
 * New decks say how many plain copies they have where the rarity should be: "2" beside "Ultra Rare" is two
 * Commons and an Ultra Rare. "New artwork" beside nothing but bonus versions is one plain copy.
 */
function versionsInDeck(printings: Json[], setName: string): Version[] {
  const plain = /all-foil/i.test(setName) ? 'Ultra Rare' : 'Common'
  return [...Map.groupBy<string, Json>(printings, (p) => p.set_code)].flatMap(([number, alike]) => {
    const rarities = [...new Set(alike.map(rarityOf))]
    const real = rarities.filter((r) => !NOT_A_RARITY.test(r))
    const isPlainMissing = real.length < rarities.length && real.every((r) => /secret|starlight/i.test(r))
    const copies = Number(rarities.find((r) => /^\d+$/.test(r)) ?? (isPlainMissing ? 1 : 0))
    return [
      ...(copies > 0 ? [{ number, rarity: plain, copies }] : []),
      ...real.filter((r) => copies === 0 || r !== plain).map((rarity) => ({ number, rarity, copies: 1 })),
    ]
  })
}

/** All with the id of the card, which catalog.ts makes one for each rarity. */
export function parseYugiohSetCard(c: Json, set: { id: string; code: string; name: string }): CardRow[] {
  const printings = (c.card_sets ?? []).filter(
    (s: Json) => decodeHtmlEntities(s.set_name ?? '').toLowerCase() === set.name.toLowerCase(),
  )
  if (printings.length === 0) printings.push({ set_code: `${set.code}-${c.id}` })
  return oneOfEachRarity(printings, set.name).map(({ number, rarity, copies }) => ({
    ...parseYugiohCard(c),
    id: `ygo:${set.code}:${c.id}`,
    setId: set.id,
    collectorNumber: number ?? `${set.code}-${c.id}`,
    rarity,
    product: null,
    copies,
  }))
}

/** The cards of all products of a set. */
export async function fetchYugiohCards(set: { id: string; code: string; name: string; products: string[] }): Promise<CardRow[]> {
  const cards = await fetchProduct(set)
  // Such a set has the cards of all its products already.
  const others = set.name.endsWith('(series)') ? [] : set.products.filter((name) => name !== set.name)
  for (let i = 0; i < others.length; i += 5) {
    const found = await Promise.all(others.slice(i, i + 5).map((product) => fetchProduct({ ...set, name: product })))
    others.slice(i, i + 5).forEach((product, j) => cards.push(...found[j]!.map((card) => ({ ...card, product }))))
  }
  return cards
}

async function fetchProduct(set: { id: string; code: string; name: string }): Promise<CardRow[]> {
  const find = (name: string) => findJson(`${YGO}/cardinfo.php?cardset=${encodeURIComponent(name)}`)
  let root = await find(set.name)
  // Some names are stored HTML-encoded in their database.
  if (!root && set.name.includes("'")) root = await find(set.name.replaceAll("'", '&apos;'))
  // Others it does not find by any name, though its cards do say that they are in the set.
  const cards: Json[] = root?.data ?? (await getJson(`${YGO}/cardinfo.php`)).data.filter((c: Json) => isInSet(c, set.name))
  return cards.flatMap((c) => parseYugiohSetCard(c, set))
}

const isInSet = (c: Json, setName: string) =>
  (c.card_sets ?? []).some((s: Json) => decodeHtmlEntities(s.set_name ?? '').toLowerCase() === setName.toLowerCase())

/** A printing of a card, not yet matched to our sets. */
export type YugiohPrinting = ReturnType<typeof parseYugiohCard> & {
  passcode: string
  setName: string
  collectorNumber: string
  rarity: string
  copies: number
}

const parseYugiohPrintings = (c: Json): YugiohPrinting[] =>
  [...Map.groupBy<string, Json>((c.card_sets ?? []).filter((s: Json) => s.set_name && s.set_code), (s) => s.set_name)].flatMap(
    ([setName, printings]) =>
      oneOfEachRarity(printings, decodeHtmlEntities(setName)).map(({ number, rarity, copies }) => ({
        ...parseYugiohCard(c),
        passcode: String(c.id),
        setName: decodeHtmlEntities(setName),
        collectorNumber: number,
        rarity,
        copies,
      })),
  )

/** Printings of the cards called exactly like one of [names]. */
export async function fetchYugiohPrintings(...names: string[]) {
  const root = await findJson(`${YGO}/cardinfo.php?name=${encodeURIComponent(names.join('|'))}`)
  return ((root?.data ?? []) as Json[]).flatMap(parseYugiohPrintings)
}

/** How many copies of a card a deck may have, by name; those not here may be there three times. */
export async function fetchYugiohBanlist(list: 'tcg' | 'ocg'): Promise<Record<string, number>> {
  const { data } = await getJson(`${YGO}/cardinfo.php?banlist=${list}`)
  const most: Record<string, number> = { Forbidden: 0, Banned: 0, Limited: 1, 'Semi-Limited': 2 }
  return Object.fromEntries(
    data.flatMap((c: Json) => {
      const limit = most[c.banlist_info?.[`ban_${list}`]]
      return limit === undefined ? [] : [[c.name, limit]]
    }),
  )
}

export async function fetchYugiohNames(): Promise<string[]> {
  return (await getJson(`${YGO}/cardinfo.php`)).data.map((c: Json) => c.name)
}

/** The passcode of the card with exactly this code, such as SDK-E036. */
export async function fetchYugiohPasscode(code: string): Promise<number | null> {
  return (await findJson(`${YGO}/cardsetsinfo.php?setcode=${encodeURIComponent(code)}`))?.id ?? null
}

export type EnglishCard = { name: string; imageUrl: string }

/** The English card with this passcode, which may be that of another artwork. The picture is large enough to read. */
export async function fetchEnglishCard(passcode: number): Promise<EnglishCard | null> {
  const [card] = (await findJson(`${YGO}/cardinfo.php?id=${passcode}`))?.data ?? []
  const images: Json[] = card?.card_images ?? []
  const image = images.find((i) => i.id === passcode) ?? images[0]
  return image?.image_url ? { name: card.name, imageUrl: ownPicture(image.image_url)! } : null
}

export async function searchYugiohNames(query: string): Promise<string[]> {
  const root = await findJson(`${YGO}/cardinfo.php?fname=${encodeURIComponent(query)}&num=40&offset=0`)
  return (root?.data ?? []).map((c: Json) => c.name)
}

// --- Yu-Gi-Oh! tournament decks ---

/*
 * These are what YGOPRODeck's own tournament pages use. They are not part of its documented API, so
 * they may change without notice; meta.ts keeps what was last read.
 */
const YGO_SITE = 'https://ygoprodeck.com'
const TOURNAMENTS = { format: 'TCG', placement: 'All', tier: 'NA' }

/** The archetypes with the most top places in tournaments of these days, or since the current format began. */
export async function fetchTopArchetypes(days?: { since: string; until: string | null }) {
  const url = `${YGO_SITE}/api/tournament/getTopArchetypes.php`
  const range: Record<string, string> = days ? { dateStart: days.since, dateEnd: days.until ?? 'now' } : { dateStart: 'Format' }
  const root = await getJson(url, new URLSearchParams({ ...TOURNAMENTS, ...range }))
  // It answers with the days it counted, which are others when it did not understand ours.
  if (days && (root?.dateCutoffStart !== range.dateStart || root.dateCutoffEnd !== range.dateEnd)) {
    throw new Error(`YGOPRODeck counted from ${root?.dateCutoffStart} to ${root?.dateCutoffEnd} instead of ${days.since} to ${days.until}`)
  }
  const archetypes = (Array.isArray(root?.archetypes) ? root.archetypes : [])
    .filter((a: Json) => a.arch_1 && a.quantity > 0)
    .map((a: Json) => ({
      name: decodeHtmlEntities(a.arch_1),
      decks: Number(a.quantity),
      imageUrl: a.arch_1_img ? ownPicture(`https://images.ygoprodeck.com/images/cards_small/${a.arch_1_img}.jpg`) : null,
    })) as { name: string; decks: number; imageUrl: string | null }[]
  if (archetypes.length === 0 || !(root.total > 0)) throw new Error('YGOPRODeck sent no top archetypes')
  return { since: String(root.dateCutoffStart), total: Number(root.total), archetypes }
}

/** The tournament decks of an archetype since [since], newest first. Results without a decklist are left out. */
export async function fetchArchetypeDecks(archetype: string, since: string, until: string | null = null) {
  const url = `${YGO_SITE}/api/tournament/getDecks.php`
  const form = new URLSearchParams({ ...TOURNAMENTS, archetype, dateStart: since, dateEnd: until ?? 'now' })
  const decks = await getJson(url, form)
  if (!Array.isArray(decks)) throw new Error('YGOPRODeck sent no decks')
  return decks
    .filter((d: Json) => DECK_ID.test(d.pretty_url ?? ''))
    .map((d: Json) => ({
      id: d.pretty_url as string,
      name: decodeHtmlEntities(d.deck_name ?? archetype),
      player: decodeHtmlEntities(d.tournamentPlayerName ?? ''),
      tournament: decodeHtmlEntities(d.tournamentName ?? ''),
      placement: String(d.tournamentPlacement ?? ''),
      players: Number(d.tournamentPlayerCount) || null,
      /** Such as "4 days ago". */
      played: String(d.submit_date ?? ''),
    }))
}

/** Ends in the number of the deck. */
export const DECK_ID = /^[a-z0-9-]*-[0-9]+$/

export const deckUrl = (id: string) => `${YGO_SITE}/deck/${id}`

/** Only Magic decks have a commander, and only Yu-Gi-Oh! decks an extra deck. */
export type DeckSection = 'commander' | 'main' | 'extra' | 'side'
export type MetaCard = { section: DeckSection; name: string; cardType: string; imageUrl: string | null; quantity: number }

/**
 * The cards of a deck, and all printings of them. Only its page has the cards, as lists of
 * passcodes with one for each copy.
 */
export async function fetchDeckCards(id: string): Promise<{ cards: MetaCard[]; printings: YugiohPrinting[] }> {
  const page = await (await request(deckUrl(id), 'text/html')).text()
  const sections = (['main', 'extra', 'side'] as const).map((section) => {
    const list = new RegExp(`var ${section}deckjs = '([^']*)'`).exec(page)?.[1]
    if (list === undefined) throw new Error(`No ${section} deck on the page of ${id}`)
    const copies = new Map<string, number>()
    for (const code of (JSON.parse(list || '[]') ?? []) as unknown[]) {
      const passcode = String(Number(code)) // some have leading zeros
      copies.set(passcode, (copies.get(passcode) ?? 0) + 1)
    }
    return { section, copies }
  })
  const passcodes = [...new Set(sections.flatMap((s) => [...s.copies.keys()]))]
  if (passcodes.length === 0) throw new Error(`The deck ${id} is empty`)
  const { data } = await getJson(`${YGO}/cardinfo.php?id=${passcodes.join(',')}`)
  // Every artwork of a card has a passcode of its own.
  const cards = new Map<string, Json>(
    data.flatMap((c: Json) => [c, ...(c.card_images ?? [])].map(({ id }: Json) => [String(id), c])),
  )
  const unknown = passcodes.filter((code) => !cards.has(code))
  // Half a decklist would pass for the whole one.
  if (unknown.length > 0) throw new Error(`Unknown cards in the deck ${id}: ${unknown}`)
  const inDeck = sections.flatMap(({ section, copies }) => {
    const merged = new Map<string, MetaCard>()
    for (const [code, quantity] of copies) {
      const { name, cardType, imageUrl } = parseYugiohCard(cards.get(code))
      const same = merged.get(name)
      if (same) same.quantity += quantity
      else merged.set(name, { section, name, cardType, imageUrl, quantity })
    }
    return [...merged.values()]
  })
  return { cards: inDeck, printings: data.flatMap(parseYugiohPrintings) }
}

// --- Cardmarket ---

/** Everything Cardmarket publishes about Yu-Gi-Oh! (its game number 3): about 35 MB, renewed daily. */
export async function fetchCardmarket(game: Game): Promise<{ singles: Product[]; sealed: Product[]; prices: MagicPrice[] }> {
  const get = (path: string) =>
    getJson(`https://downloads.s3.cardmarket.com/productCatalog/${path}_${game === 'MTG' ? 1 : 3}.json`)
  const [singles, sealed, prices] = await Promise.all([
    get('productList/products_singles'),
    get('productList/products_nonsingles'),
    get('priceGuide/price_guide'),
  ])
  return { singles: singles.products, sealed: sealed.products, prices: prices.priceGuides }
}
