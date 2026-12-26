import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { testClient } from 'hono/testing'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import * as catalog from '../src/catalog.js'
import { JOBS } from '../src/jobs.js'
import { dayOf, placeOf } from '../src/meta.js'
import { db } from '../src/db.js'
import app, { type AppType } from '../src/index.js'
import { refreshMagicPrices } from '../src/prices.js'
import { recordPrices } from '../src/history.js'
import { sendAlerts } from '../src/alerts.js'
import { ownPicture } from '../src/pictures.js'
import { cardNames, cardPrices, magicProducts, pictures, portfolioDays, pushSubscriptions, users } from '../src/schema.js'

const push = vi.hoisted(() => ({ sent: [] as unknown[][], fail: undefined as number | undefined }))
vi.mock('web-push', async (original) => ({
  ...(await original<object>()),
  sendNotification: async (...args: unknown[]) => {
    push.sent.push(args)
    if (push.fail) throw Object.assign(new Error('gone'), { statusCode: push.fail })
  },
}))

/** What goes on after an answer. Vercel waits for it, and so does the next test. */
const background = vi.hoisted(() => new Set<Promise<unknown>>())
vi.mock('@vercel/functions', async (original) => ({
  ...(await original<object>()),
  waitUntil: (work: Promise<unknown>) => {
    const done = work.catch(() => {}).finally(() => background.delete(done))
    background.add(done)
  },
}))

/** Canned answers of the card databases, by URL fragment. */
const upstream: Record<string, unknown> = {
  'api.scryfall.com/sets': {
    data: [
      { code: 'fdn', name: 'Foundations', released_at: '2024-11-15', card_count: 2, set_type: 'core' },
      { code: 'zzz', name: 'Future Set', released_at: '2999-01-01', card_count: 5, set_type: 'expansion' },
      { code: 'dig', name: 'Digital', released_at: '2020-01-01', card_count: 5, digital: true },
    ],
  },
  'DeckList.json': {
    data: [{ fileName: 'Cats_FDN', name: 'Cats', code: 'FDN', type: 'Jumpstart', releaseDate: '2024-11-15' }],
  },
  'decks/Cats_FDN.json': {
    data: {
      mainBoard: [
        { name: 'Cat', count: 2, setCode: 'FDN', number: '7', rarity: 'common', identifiers: { scryfallId: 'cat' } },
        { name: 'Cat', count: 1, setCode: 'FDN', number: '7', rarity: 'common', identifiers: { scryfallId: 'cat' } },
      ],
    },
  },
  'cardsets.php': [
    { set_name: 'Structure Deck: Blue-Eyes', set_code: 'SDBE', num_of_cards: 1, tcg_date: '2014-10-17' },
    { set_name: 'Legend of Blue Eyes', set_code: 'LOB', num_of_cards: 355, tcg_date: '2002-03-08' },
    { set_name: 'Legend of Blue Eyes (25th Anniversary Edition)', set_code: 'LOB', num_of_cards: 14, tcg_date: '2023-04-20' },
    { set_name: 'Duelist&apos;s Pack', set_code: 'DP', num_of_cards: 1, tcg_date: '2010-01-01' },
  ],
  'cardinfo.php?cardset=Structure': {
    data: [
      {
        id: 89631139, name: 'Blue-Eyes White Dragon', type: 'Normal Monster', atk: 3000, def: 2500, level: 8,
        desc: 'Legendary dragon.',
        card_sets: [{ set_name: 'Structure Deck: Blue-Eyes', set_code: 'SDBE-EN001', set_rarity: 'Ultra Rare' }],
        card_images: [{ image_url_small: 'https://img/be.jpg' }],
      },
    ],
  },
  'cardsetsinfo.php?setcode=SDBE-044': { id: 89631139, set_code: 'SDBE-044' },
  'cardinfo.php?name=Destiny%20HERO%20-%20Doom%20Overlord%7CDestiny%20HERO%20-%20Unprinted': {
    data: [
      {
        id: 7, name: 'Destiny HERO - Doom Overlord', type: 'Fusion Monster',
        card_sets: [{ set_name: "Duelist's Pack", set_code: 'DP-EN001', set_rarity: 'Rare' }],
        card_images: [{ image_url_small: 'https://img/doom.jpg' }],
      },
      { id: 8, name: 'Destiny HERO - Unprinted', type: 'Effect Monster' },
    ],
  },
  'cardinfo.php?name=Destiny%20Draw': {
    data: [
      {
        id: 45809008, name: 'Destiny Draw', type: 'Spell Card',
        card_sets: [
          { set_name: 'Structure Deck: Blue-Eyes', set_code: 'SDBE-EN020', set_rarity: 'Common' },
          { set_name: "Duelist's Pack", set_code: 'DP-EN023', set_rarity: 'Ultimate Rare' },
          { set_name: "Duelist's Pack", set_code: 'DP-EN023', set_rarity: 'Rare' },
        ],
      },
    ],
  },
  'q=%21%22Cat%22': {
    data: [
      { id: 'cat', set: 'fdn', name: 'Cat', collector_number: '7' },
      { id: 'cat2', set: 'fdn', name: 'Cat', collector_number: '300' },
      { id: 'cat3', set: 'blb', name: 'Cat', collector_number: '7' },
    ],
  },
  'cards/search?q=set%3Afdn': {
    data: [
      { id: 'cat', name: 'Cat', collector_number: '7', rarity: 'common', type_line: 'Creature', mana_cost: '{W}', power: '1', toughness: '1' },
      { id: 'dog', name: 'Dog', collector_number: '8', rarity: 'rare', type_line: 'Creature' },
    ],
  },
  'catalog/card-names': { data: ['Cat', 'Lightning Bolt', 'Sol Ring'] },
  'cards/11111111-1111-1111-1111-111111111111': { cardmarket_id: 795556, prices: { eur: '0.25' } },
  'cards/collection': { data: [{ id: '11111111-1111-1111-1111-111111111111', cardmarket_id: 21, set: 'fdn', collector_number: '4', name: 'Cat Collector', type_line: 'Creature', legalities: { modern: 'banned', commander: 'legal' }, color_identity: ['W'] }] },
  'banlist=tcg': { data: [{ name: 'Destiny Draw', banlist_info: { ban_tcg: 'Limited' } }, { name: 'Old Card', banlist_info: { ban_ocg: 'Forbidden' } }] },
  'products_singles_1.json': {
    products: [
      { idProduct: 21, name: 'Cat Collector', idExpansion: 5 },
      { idProduct: 22, name: 'Cat Collector', idExpansion: 6 },
      { idProduct: 23, name: 'Cat Collector', idExpansion: 7 },
    ],
  },
  'products_nonsingles_1.json': { products: [{ idProduct: 3, name: "WCD 1996: Mark Justice's Deck", idExpansion: 7 }] },
  'price_guide_1.json': {
    priceGuides: [
      { idProduct: 21, trend: 0.25, avg30: 0.3, low: 0.02, 'trend-foil': 2, 'avg30-foil': 2, 'low-foil': 1 },
      { idProduct: 22, trend: 0.2, avg30: 0.2, low: 0.02 },
      { idProduct: 23, trend: 0.1, avg30: 0.1, low: 0.02 },
    ],
  },
  'products_singles_3.json': {
    products: [
      { idProduct: 12, name: 'Destiny Draw', idExpansion: 2 },
      { idProduct: 11, name: 'Destiny Draw', idExpansion: 2 },
      { idProduct: 13, name: 'Destiny Draw', idExpansion: 3 },
      { idProduct: 14, name: 'Destiny Draw', idExpansion: 4 },
    ],
  },
  'products_nonsingles_3.json': {
    products: [
      { idProduct: 1, name: "Duelist's Pack Booster", idExpansion: 2 },
      { idProduct: 2, name: 'Blue-Eyes Structure Deck', idExpansion: 3 },
      { idProduct: 3, name: "Duelist's Pack (Japanese) Booster", idExpansion: 4 },
    ],
  },
  'price_guide_3.json': {
    priceGuides: [
      { idProduct: 11, trend: 0.1, avg30: 0.2, low: 0.02 },
      { idProduct: 12, trend: null, avg30: 5.5, low: 3 },
    ],
  },
  'getTopArchetypes.php': {
    dateCutoffStart: '2026-12-04',
    total: 100,
    archetypes: [
      { arch_1: 'Blue-Eyes', quantity: 40, arch_1_img: 89631139 },
      { arch_1: 'Duelist&apos;s HERO', quantity: 10 },
    ],
  },
  'tournament/getDecks.php': [
    {
      deck_name: 'Blue-Eyes Turbo', pretty_url: 'blue-eyes-turbo-7', tournamentPlayerName: 'Seto K.',
      tournamentName: 'Domino Regional', tournamentPlacement: 'Winner', tournamentPlayerCount: 41, submit_date: '4 days ago',
    },
    { deck_name: null, pretty_url: null, tournamentName: 'Domino Regional', tournamentPlacement: 'Top 8' },
    { deck_name: 'New', pretty_url: 'new-8', tournamentName: 'Domino Regional', tournamentPlacement: 'Top 4' },
  ],
  'deck/blue-eyes-turbo-7': `<script>
    var maindeckjs = '["89631139","89631139","89631140","45809008"]';
    var extradeckjs = '["00000001"]';
    var sidedeckjs = '["45809008","45809008"]';
  </script>`,
  'cardinfo.php?id=89631139,89631140,45809008,1': {
    data: [
      { id: 89631139, name: 'Blue-Eyes White Dragon', type: 'Normal Monster', card_images: [{ id: 89631139, image_url_small: 'https://img/be.jpg' }, { id: 89631140 }] },
      { id: 45809008, name: 'Destiny Draw', type: 'Spell Card' },
      { id: 1, name: 'Fusion', type: 'Fusion Monster', card_sets: [{ set_name: "Duelist's Pack", set_code: 'DP-EN001', set_rarity: 'Rare' }], card_images: [{ id: 1, image_url_small: 'https://img/f.jpg' }] },
    ],
  },
  'api/v7/cardinfo.php': {
    data: ['Destiny HERO - Doom Lord', 'Destiny HERO - Doom Overlord', 'Overlord Exchange', 'Destiny Draw', 'Blue-Eyes White Dragon'].map((name) => ({ name })),
  },
}
// Clerk's, whose address is in the publishable key of vitest.config.ts.
const ISSUER = 'https://clerk.test'
const clerkKeys = await generateKeyPair('RS256')
upstream['clerk.test/.well-known/jwks.json'] = {
  keys: [{ ...(await exportJWK(clerkKeys.publicKey)), kid: 'key', alg: 'RS256', use: 'sig' }],
}
const fetchMock = vi.fn(async (input: string | URL) => {
  const url = String(input)
  const match = Object.keys(upstream).find((k) => url.includes(k))
  const answer = match && upstream[match]
  if (typeof answer === 'string') return new Response(answer) // a web page
  return answer ? Response.json(answer) : new Response('{}', { status: 404 })
})
vi.stubGlobal('fetch', fetchMock)

const BLUE_EYES = 'ygo:SDBE:89631139'
const client = testClient(app as AppType)

beforeAll(() => migrate(db, { migrationsFolder: './migrations' }))
beforeEach(async () => {
  while (background.size > 0) await Promise.all(background)
  await db.execute(sql`truncate users, deleted_accounts, user_items, sets, cards, precons, precon_cards, list_shares, list_follows, card_names, market_products, market_expansions, magic_products, magic_product_ids, meta_pages, portfolio_days, card_prices, price_watches, price_alerts, sync_batches, last_imports, blocks, reports, job_runs, rate_limits, push_subscriptions, server_keys, friendships, messages, chat_reads, purchases, pictures, binders, copies, last_edits, decks, magic_rules, trades, notifications, price_targets`)
  fetchMock.mockClear()
})
afterAll(() => db.$client.end())

/** A session token as Clerk makes them. */
const clerkToken = (claims: Record<string, unknown>, { expires = '1m', key = clerkKeys.privateKey, issuer = ISSUER } = {}) =>
  new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'key' }).setIssuer(issuer).setIssuedAt().setExpirationTime(expires).sign(key)
const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })
/** Signs in with Clerk. The account is made on the first request. */
const signIn = async (username = 'yugi', clerkId = `user_${username}`) => {
  const as = bearer(await clerkToken({ sub: clerkId, username }))
  await ok(await client.v1.me.$get({}, as))
  return as
}
/** The body of a response that must have succeeded. */
async function ok<R extends { ok: boolean; json(): Promise<unknown> }>(res: R) {
  expect(res.ok).toBe(true)
  return (await res.json()) as Exclude<Awaited<ReturnType<R['json']>>, { error: string }>
}
const entry = (quantity: number) => ({ quantity, foilQuantity: 0, updatedAt: 1 })
type Sync = Parameters<typeof client.v1.me.sync.$post>[0]['json']
type Settings = Parameters<typeof client.v1.me.lists.$post>[0]['json']
type As = { headers: Record<string, string> }
async function makeList(as: As, settings: Partial<Settings> = {}) {
  const json: Settings = { id: randomUUID(), name: 'Wanted', game: 'MTG', type: 'WANT', public: false, people: [], ...settings }
  await ok(await client.v1.me.lists.$post({ json }, as))
  return json.id
}
const addCard = (as: As, id: string, cardId: string | null, cardName: string, delta = 1, foil = false) =>
  client.v1.me.lists[':id'].cards.$post({ param: { id }, json: { foil, cardId, cardName, delta } }, as)
const open = (id: string, as?: As) => client.v1.lists[':id'].$get({ param: { id } }, as)
const overview = async (as: As) => ok(await client.v1.me.lists.$get({ query: { game: 'MTG' } }, as))
const cron = (job: string) => app.request(`/cron/${job}`, { headers: { Authorization: 'Bearer cron-secret' } })
async function sync(as: { headers: Record<string, string> }, json: Sync) {
  const res = await client.v1.me.sync.$post({ json }, as)
  return ok(res)
}

test('the first visit can be several requests at once', async () => {
  for (let round = 0; round < 10; round++) {
    const as = await signIn(`mai${round}`)
    const answers = await Promise.all(Array.from({ length: 8 }, async () => ok(await client.v1.me.$get({}, as))))
    expect(new Set(answers.map((a) => a.id)).size).toBe(1)
  }
})

test('an account is made on the first visit and follows its Clerk user through a new name', async () => {
  const me = async (as: As) => ok(await client.v1.me.$get({}, as))
  const first = await me(await signIn('Yugi', 'user_1'))
  expect(first.username).toBe('yugi')
  expect(await me(await signIn('atem', 'user_1'))).toEqual({ ...first, username: 'atem' })

  // Someone else takes a name whose former owner has not been back since giving it up.
  const kaiba = await me(await signIn('atem', 'user_2'))
  expect(kaiba.id).not.toBe(first.id)
  expect(await me(await signIn('pharaoh', 'user_1'))).toEqual({ ...first, username: 'pharaoh' })
})

test('whoever registers before the premium model has its features for good', async () => {
  const me = async (as: As) => ok(await client.v1.me.$get({}, as))
  const yugi = await signIn()
  expect(await me(yugi)).toMatchObject({ tier: 'LEGACY', premium: true })
  await db.update(users).set({ tier: 'FREE' })
  expect(await me(yugi)).toMatchObject({ tier: 'FREE', premium: false })
  // A visit or a new name does not make anyone a legacy user again.
  expect(await me(await signIn('atem', 'user_yugi'))).toMatchObject({ username: 'atem', tier: 'FREE' })
  await db.update(users).set({ tier: 'PREMIUM' })
  expect(await me(await signIn('atem', 'user_yugi'))).toMatchObject({ tier: 'PREMIUM', premium: true })
})

test('first requests at the same time make one account', async () => {
  const as = bearer(await clerkToken({ sub: 'user_1', username: 'yugi' }))
  const all = await Promise.all(Array.from({ length: 5 }, async () => ok(await client.v1.me.$get({}, as))))
  expect(new Set(all.map((u) => u.id)).size).toBe(1)
})

test('only valid session tokens of this Clerk application are let in', async () => {
  const claims = { sub: 'user_1', username: 'yugi' }
  const status = async (token: string) => (await client.v1.me.$get({}, bearer(token))).status
  expect(await status(await clerkToken(claims))).toBe(200)
  expect(await status(await clerkToken(claims, { expires: '-1m' }))).toBe(401)
  expect(await status(await clerkToken(claims, { issuer: 'https://other.test' }))).toBe(401)
  expect(await status(await clerkToken(claims, { key: (await generateKeyPair('RS256')).privateKey }))).toBe(401)
  expect(await status(await clerkToken({ ...claims, sts: 'pending' }))).toBe(401)
  expect(await status('a-token-from-before-clerk')).toBe(401)
  expect((await client.v1.me.$get({})).status).toBe(401)
})

test('old versions of the Android app are told to update', async () => {
  const res = await client.v1.auth.login.$post({ json: { username: 'yugi', password: 'password' } } as never)
  expect(res.status).toBe(410)
  expect(await res.json()).toEqual({ error: expect.stringContaining('Update the app') })
})

test('sync carries changes and removals between devices, and only to their owner', async () => {
  const phone = await signIn()
  const kaiba = await signIn('kaiba')
  const first = await sync(phone, {
    since: 0,
    changes: [
      { kind: 'collection', key: 'mtg:fdn:cat', data: entry(2) },
      { kind: 'fav_card', key: 'mtg:fdn:cat', data: {} },
    ],
  })
  expect(first).toEqual({ rev: 1, items: [] })

  const tablet = await sync(phone, { since: 0, changes: [] })
  expect(tablet.rev).toBe(1)
  expect(tablet.items).toHaveLength(2)
  expect(await sync(kaiba, { since: 0, changes: [] })).toEqual({ rev: 0, items: [] })

  // The tablet removes the cards while the phone favourites a set.
  const removed = await sync(phone, { since: 1, changes: [{ kind: 'collection', key: 'mtg:fdn:cat', data: null }] })
  const phoneAgain = await sync(phone, { since: 1, changes: [{ kind: 'fav_set', key: 'mtg:fdn', data: {} }] })
  expect(removed.rev).toBe(2)
  expect(phoneAgain).toEqual({ rev: 3, items: [{ kind: 'collection', key: 'mtg:fdn:cat', data: null }] })
  // A brand-new device is not told about things that no longer exist.
  expect((await sync(phone, { since: 0, changes: [] })).items.map((i) => i.kind).sort()).toEqual(['fav_card', 'fav_set'])
})

test('sync rejects malformed items', async () => {
  const yugi = await signIn()
  const res = await client.v1.me.sync.$post(
    { json: { since: 0, changes: [{ kind: 'collection', key: 'x', data: { quantity: -1 } as never }] } },
    yugi,
  )
  expect(res.status).toBe(400)
})

test('catalog: released paper sets only, cards downloaded once', async () => {
  const sets = await ok(await client.v1.catalog.sets.$get({ query: {} }))
  expect(sets.sets.map((s) => [s.id, s.name, s.category])).toEqual([
    ['mtg:fdn', 'Foundations', 'Core Sets'],
    ['ygo:SDBE', 'Structure Deck: Blue-Eyes', 'Structure & Starter Decks'],
    ['ygo:DP', "Duelist's Pack", 'Booster Sets'],
    ['ygo:LOB', 'Legend of Blue Eyes', 'Booster Sets'], // not its anniversary reprint
  ])
  fetchMock.mockClear()
  const get = () => client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } })
  await get()
  const res = await get()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(res.headers.get('Cache-Control')).toContain('s-maxage')
  expect(((await res.json()) as { cards: unknown[] }).cards).toEqual([
    {
      id: BLUE_EYES, setId: 'ygo:SDBE', game: 'YUGIOH', name: 'Blue-Eyes White Dragon',
      collectorNumber: 'SDBE-EN001', rarity: 'Ultra Rare', cardType: 'Normal Monster',
      manaOrStats: 'ATK 3000 / DEF 2500 • LV 8', description: 'Legendary dragon.', imageUrl: 'https://img/be.jpg', product: null, copies: 1,
    },
  ])
})

test('a set renamed by the daily refresh is downloaded again', async () => {
  await client.v1.catalog.sets.$get({ query: {} })
  const get = async () => ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } }))
  await get()
  await db.execute(sql`update sets set name = 'Old Name' where id = 'ygo:SDBE'`)
  const refresh = () => cron('catalog')
  const downloads = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('cardset=')).length
  expect((await refresh()).status).toBe(200)
  expect((await get()).set.name).toBe('Structure Deck: Blue-Eyes')
  expect(downloads()).toBe(2)
  await refresh() // nothing changed, so nothing to download
  await get()
  expect(downloads()).toBe(2)
})

test('a collection comes without the text of its cards, which is read when one is opened', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  await ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } }))
  await ok(await client.v1.me.collection.$post({ json: { cardId: BLUE_EYES, delta: 2 } }, yugi))
  const { cards } = await ok(await client.v1.me.collection.$get({ query: { game: 'YUGIOH' } }, yugi))
  expect(cards).toMatchObject([{ id: BLUE_EYES, quantity: 2, setName: 'Structure Deck: Blue-Eyes' }])
  expect(cards[0]).not.toHaveProperty('description')
  const text = (id: string) => client.v1.catalog.cards[':id'].text.$get({ param: { id } })
  expect(await ok(await text(BLUE_EYES))).toEqual({ text: 'Legendary dragon.' })
  expect((await text('ygo:NO:1')).status).toBe(404)
})

test('a card that gets another number upstream keeps the one it had', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  await db.execute(sql`insert into cards values ('ygo:SDBE:89631140', 'ygo:SDBE', 'YUGIOH', 'Blue-Eyes White Dragon', 'SDBE-EN001', 'Ultra Rare', '', '', '')`)
  const { cards } = await ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } }))
  expect(cards).toMatchObject([{ id: 'ygo:SDBE:89631140', description: 'Legendary dragon.' }])
  await ok(await client.v1.me.precons[':id'].owned.$post({ param: { id: 'precon:ygo:set:SDBE' }, json: { delta: 1 } }, yugi))
  const { items } = await sync(yugi, { since: 0, changes: [] })
  expect(items.filter((i) => i.kind === 'collection')).toMatchObject([{ key: 'ygo:SDBE:89631140', data: { quantity: 1 } }])
})

test('the migration for cards that were there twice corrects collections and their values', async () => {
  const yugi = await signIn()
  const { id } = await ok(await client.v1.me.$get({}, yugi))
  await client.v1.catalog.sets.$get({ query: {} })
  const [OLD, KEPT, SECOND_OLD, SECOND_KEPT] = ['ygo:SDBE:1', 'ygo:SDBE:2', 'ygo:SDBE:3', 'ygo:SDBE:4']
  await db.execute(sql`insert into cards select 'ygo:SDBE:' || n, 'ygo:SDBE', 'YUGIOH', name, number, 'Common', '', '', ''
    from (values (1, 'Ghost Ogre', 'E1'), (2, 'Ghost Ogre', 'E1'), (3, 'Ash', 'E3'), (4, 'Ash', 'E3'), (5, 'Ash', 'E5')) v (n, name, number)`)
  await db.execute(sql`insert into precon_cards select 'precon:ygo:set:SDBE', 'ygo:SDBE:' || n, 1 from generate_series(1, 5) n`)
  await sync(yugi, {
    since: 0,
    changes: [
      { kind: 'collection', key: OLD, data: entry(3) },
      { kind: 'collection', key: KEPT, data: entry(3) },
      { kind: 'collection', key: SECOND_OLD, data: entry(2) },
      { kind: 'fav_card', key: SECOND_OLD, data: {} },
    ],
  })
  await db.insert(portfolioDays).values({
    userId: id, game: 'YUGIOH', day: '2026-12-24', value: 3.4, copies: 8,
    cards: { [OLD]: [3, 0.4], [KEPT]: [3, 0.4], [SECOND_OLD]: [2, 0.5] },
  })

  const statements = readFileSync('migrations/0008_duplicate_cards.sql', 'utf8').split('--> statement-breakpoint')
  await db.transaction(async (tx) => {
    for (const statement of statements) await tx.execute(sql.raw(statement))
  })

  const { items } = await sync(yugi, { since: 1, changes: [] })
  expect(new Map(items.map((i) => [`${i.kind} ${i.key}`, i.data]))).toEqual(
    new Map<string, unknown>([
      [`collection ${OLD}`, null],
      [`collection ${KEPT}`, entry(3)],
      [`collection ${SECOND_OLD}`, null],
      [`collection ${SECOND_KEPT}`, entry(2)],
      [`fav_card ${SECOND_OLD}`, null],
      [`fav_card ${SECOND_KEPT}`, {}],
    ]),
  )
  expect(await db.select().from(portfolioDays)).toMatchObject([
    { value: 2.2, copies: 5, cards: { [KEPT]: [3, 0.4], [SECOND_OLD]: [2, 0.5] } },
  ])
  const left = await db.execute(sql`select card_id from precon_cards order by 1`)
  expect(left.rows.map((r) => r.card_id)).toEqual([KEPT, SECOND_KEPT, 'ygo:SDBE:5'])
})

test('a collection can be exported, and imported again or from another app', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } })
  await sync(yugi, { since: 0, changes: [{ kind: 'collection', key: BLUE_EYES, data: entry(2) }] })
  const res = await client.v1.me.export.$get({ query: { game: 'YUGIOH' } }, yugi)
  const csv = await res.text()
  expect(csv).toBe(
    'Quantity,Name,Set code,Set name,Collector number,Rarity,Card ID,Foil,Condition,Language\r\n' +
      `2,Blue-Eyes White Dragon,SDBE,Structure Deck: Blue-Eyes,SDBE-EN001,Ultra Rare,${BLUE_EYES},,Near Mint,English\r\n`,
  )
  const read = async (game: 'YUGIOH' | 'MTG', text: string) => {
    const found = await ok(await client.v1.catalog.import.$post({ json: { game, text } }))
    return { cards: found.cards.map((c) => [c.card.id, c.quantity]), unknown: found.unknown }
  }
  expect(await read('YUGIOH', csv)).toEqual({ cards: [[BLUE_EYES, 2]], unknown: [] })

  // Known by its number, only at YGOPRODeck, and not saying which version.
  expect(await read('YUGIOH', 'cardname,cardq,cardcode\n"Blue-Eyes White Dragon",1,SDBE-DE001\nDestiny Draw,3,DP-EN023\nDestiny Draw,1,\n')).toEqual({
    cards: [[BLUE_EYES, 1], ['ygo:DP:45809008', 3]],
    unknown: ['1x Destiny Draw'],
  })
  const cat = '11111111-1111-1111-1111-111111111111'
  const collection = upstream['cards/collection']
  upstream['cards/collection'] = { data: [{ id: cat, set: 'fdn', name: 'Cat', collector_number: '7' }] }
  expect(await read('MTG', `Name,Set code,Collector number,Foil,Quantity,Scryfall ID\nCat,FDN,7,foil,1,${cat}\nCat,FDN,7,normal,2,${cat}`)).toEqual({
    cards: [[`mtg:fdn:${cat}`, 3]], unknown: [],
  })
  expect(await read('MTG', '1 Cat (FDN) 7\n2x Dog')).toEqual({ cards: [[`mtg:fdn:${cat}`, 1]], unknown: ['2x Dog'] })
  upstream['cards/collection'] = collection

  const owned = async () => Object.fromEntries((await sync(yugi, { since: 0, changes: [] })).items.map((i) => [i.key, (i.data as { quantity: number }).quantity]))
  const cards = [{ id: BLUE_EYES, quantity: 5 }, { id: 'ygo:DP:45809008', quantity: 1 }]
  await ok(await client.v1.me.import.$post({ json: { cards, replace: false } }, yugi))
  expect(await owned()).toEqual({ [BLUE_EYES]: 7, 'ygo:DP:45809008': 1 })
  await ok(await client.v1.me.import.$post({ json: { cards, replace: true } }, yugi))
  expect(await owned()).toEqual({ [BLUE_EYES]: 5, 'ygo:DP:45809008': 1 })
})

test('deleting an account deletes all that is theirs, and it is not made again by an old token', async () => {
  const yugi = await signIn()
  const kaiba = await signIn('kaiba')
  await sync(yugi, { since: 0, changes: [{ kind: 'collection', key: 'mtg:fdn:cat', data: entry(2) }] })
  await sync(kaiba, { since: 0, changes: [{ kind: 'collection', key: 'mtg:fdn:cat', data: entry(1) }] })
  await makeList(yugi, { people: ['kaiba'] })
  const kept = await makeList(kaiba, { people: ['yugi'] })
  expect((await overview(kaiba)).shared).toHaveLength(1)

  expect((await client.v1.me.$delete({})).status).toBe(401)
  await ok(await client.v1.me.$delete({}, yugi))
  await ok(await client.v1.me.$delete({}, yugi)) // again, as when Clerk could not be reached
  expect((await client.v1.me.$get({}, yugi)).status).toBe(401)

  const left = await db.execute(sql`select username, (select count(*)::int from user_items where user_id = u.id) items,
    (select count(*)::int from list_shares) shares from users u`)
  expect(left.rows).toEqual([{ username: 'kaiba', items: 2, shares: 0 }])
  expect((await open(kept, kaiba)).status).toBe(200)

  // Someone who comes back later starts anew.
  await db.execute(sql`update deleted_accounts set deleted_at = now() - interval '3 minutes'`)
  expect((await sync(await signIn(), { since: 0, changes: [] })).items).toEqual([])
})

test('web edits reach the phone, and simultaneous taps all count', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  await Promise.all(
    Array.from({ length: 5 }, () => client.v1.me.collection.$post({ json: { cardId: 'mtg:fdn:dog', delta: 1 } }, yugi)),
  )
  const pulled = await sync(yugi, { since: 0, changes: [] })
  expect(pulled.items).toMatchObject([{ kind: 'collection', key: 'mtg:fdn:dog', data: { quantity: 5 } }])

  const set = await client.v1.me.sets[':id'].$get({ param: { id: 'mtg:fdn' } }, yugi)
  const { cards } = (await set.json()) as { cards: { name: string; quantity: number }[] }
  expect(cards.map((c) => [c.name, c.quantity])).toEqual([['Cat', 0], ['Dog', 5]])
  const collection = await ok(await client.v1.me.collection.$get({ query: { game: 'MTG' } }, yugi))
  expect(collection).toMatchObject({ pending: 0, cards: [{ name: 'Dog', setName: 'Foundations', quantity: 5 }] })
  const { sets } = await ok(await client.v1.me.sets.$get({ query: { game: 'MTG' } }, yugi))
  expect(sets).toMatchObject([{ id: 'mtg:fdn', collected: 1 }])
})

test('a precon adds and removes all of its cards', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  const id = 'precon:mtg:deck:Cats_FDN'
  const own = (delta: 1 | -1) => client.v1.me.precons[':id'].owned.$post({ param: { id }, json: { delta } }, yugi)
  expect((await own(1)).status).toBe(200)
  const items = (await sync(yugi, { since: 0, changes: [] })).items
  expect(items).toContainEqual({ kind: 'precon_owned', key: id, data: { count: 1 } })
  expect(items).toContainEqual({ kind: 'collection', key: 'mtg:fdn:cat', data: expect.objectContaining({ quantity: 3 }) })
  await own(-1)
  await own(-1) // none left; must not go negative or touch the cards
  expect((await sync(yugi, { since: 0, changes: [] })).items).toEqual([])
})

test('lists show printings, any-version entries and cards of custom decks', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } })
  await sync(yugi, {
    since: 0,
    changes: [
      { kind: 'collection', key: 'custom:ygo:abc:1', data: entry(1) },
      {
        kind: 'custom_precon',
        key: 'precon:custom:abc',
        data: {
          setId: 'custom:ygo:abc', name: 'My deck', game: 'YUGIOH', category: 'Custom', releaseYear: 2024,
          setCode: 'PRE-ABC', description: '', cards: [{ name: 'Kuriboh', quantity: 1 }],
        },
      },
    ],
  })
  const id = await makeList(yugi, { game: 'YUGIOH' })
  await addCard(yugi, id, BLUE_EYES, 'Blue-Eyes White Dragon')
  await addCard(yugi, id, null, 'Dark Magician')
  await addCard(yugi, id, null, 'dark magician')
  await addCard(yugi, id, 'custom:ygo:abc:1', 'Kuriboh')
  const { entries } = await ok(await open(id, yugi))
  expect(entries).toMatchObject([
    { cardName: 'Blue-Eyes White Dragon', card: { rarity: 'Ultra Rare', setCode: 'SDBE' }, quantity: 1 },
    { entryKey: 'any:YUGIOH:dark magician', card: null, quantity: 2 },
    { cardName: 'Kuriboh', card: { setName: 'My deck' }, ownedPrinting: 1 },
  ])
  const collection = await ok(await client.v1.me.collection.$get({ query: { game: 'YUGIOH' } }, yugi))
  expect(collection.cards).toMatchObject([{ name: 'Kuriboh', setName: 'My deck', setCode: 'PRE-ABC' }])
})

test('a custom precon can be typed in and added at once', async () => {
  const yugi = await signIn()
  const create = (decklist: string) =>
    client.v1.me.precons.$post(
      { json: { game: 'MTG', name: 'My box', category: '', releaseYear: 2024, decklist, addToCollection: true } },
      yugi,
    )
  expect((await create(' \n')).status).toBe(400)
  const { id } = await ok(await create('3 Cat\n\n2x Dog\nSol Ring'))
  const { precons } = await ok(await client.v1.me.precons.$get({ query: { game: 'MTG' } }, yugi))
  expect(precons).toMatchObject([{ id, name: 'My box', category: 'Custom Precon', owned: 1, cardCount: 6 }])
  const { cards, stats } = await ok(await client.v1.me.collection.$get({ query: { game: 'MTG' } }, yugi))
  expect(cards.map((c) => [c.name, c.quantity]).sort()).toEqual([['Cat', 3], ['Dog', 2], ['Sol Ring', 1]])
  expect(stats).toEqual({ copies: 6, unique: 3, uniqueNames: 3, precons: 1 })
})

test('users keep any number of lists, which only they can change', async () => {
  const yugi = await signIn()
  const kaiba = await signIn('kaiba')
  const first = await makeList(yugi)
  await makeList(yugi, { name: 'Binder', type: 'TRADE' })
  await makeList(yugi, { name: 'Deck ideas', type: 'OTHER' })
  await makeList(yugi, { game: 'YUGIOH' })
  await addCard(yugi, first, 'mtg:fdn:cat', 'Cat', 3)
  await addCard(yugi, first, 'mtg:fdn:cat', 'Cat', 1, true) // foils are listed apart
  expect((await overview(yugi)).own).toMatchObject([
    { name: 'Wanted', cards: 4, owner: 'yugi' },
    { name: 'Binder', cards: 0 },
    { name: 'Deck ideas' },
  ])
  const onLists = await ok(
    await client.v1.me.cards[':id'].lists.$get({ param: { id: 'mtg:fdn:cat' }, query: { game: 'MTG' } }, yugi),
  )
  expect(onLists.lists.map((l) => l.quantity)).toEqual([3, 0, 0])

  const param = { id: first }
  const rename = (as: As, name: string) => client.v1.me.lists[':id'].$patch({ param, json: { name } }, as)
  expect((await rename(kaiba, 'Mine')).status).toBe(404)
  expect((await addCard(kaiba, first, null, 'Dog')).status).toBe(404)
  expect((await client.v1.me.lists[':id'].$delete({ param }, kaiba)).status).toBe(404)
  expect((await client.v1.me.lists[':id'].people.$get({ param }, kaiba)).status).toBe(404)
  const data = { name: 'Stolen', game: 'MTG' as const, type: 'WANT' as const, public: true, createdAt: 1 }
  const steal = await client.v1.me.sync.$post({ json: { since: 0, changes: [{ kind: 'card_list', key: first, data }] } }, kaiba)
  expect(steal.status).toBe(409)
  expect((await rename(yugi, ' ')).status).toBe(400)
  expect((await rename(yugi, 'Renamed')).status).toBe(200)
  expect(await ok(await open(first, yugi))).toMatchObject({ list: { name: 'Renamed', public: false, mine: true } })

  await client.v1.me.lists[':id'].$delete({ param }, yugi)
  expect((await open(first, yugi)).status).toBe(404)
  expect((await sync(yugi, { since: 0, changes: [] })).items.map((i) => i.kind)).toEqual(['card_list', 'card_list', 'card_list'])
})

test('a public list is open to everyone, a private one only to the people it is shared with', async () => {
  const [yugi, kaiba, joey] = [await signIn(), await signIn('kaiba'), await signIn('joey')]
  const id = await makeList(yugi)
  await addCard(yugi, id, null, 'Cat')
  const forKaiba = await makeList(yugi, { people: ['kaiba'] })
  expect((await open(forKaiba, kaiba)).status).toBe(200)
  await client.v1.me.lists[':id'].$delete({ param: { id: forKaiba } }, yugi)
  const statuses = async () => [(await open(id)).status, (await open(id, joey)).status, (await open(id, kaiba)).status]
  expect(await statuses()).toEqual([403, 403, 403])
  expect(await (await open(id)).json()).toEqual({ error: 'This is a private list.', signedIn: false })

  const people = async (q: string) => (await ok(await client.v1.me.people.$get({ query: { q } }, yugi))).people
  expect(await people('AIB')).toEqual(['kaiba'])
  // Nobody can leaf through all names: short ones have to be exact.
  expect(await people('')).toEqual([])
  expect(await people('ai')).toEqual([])
  const share = (names: string[]) =>
    client.v1.me.lists[':id'].people.$put({ param: { id }, json: { people: names } }, yugi)
  await share(['kaiba', 'nobody', 'yugi'])
  expect(await ok(await client.v1.me.lists[':id'].people.$get({ param: { id } }, yugi))).toEqual({ people: ['kaiba'] })
  expect(await statuses()).toEqual([403, 403, 200])
  expect((await overview(kaiba)).shared).toMatchObject([{ id, owner: 'yugi', cards: 1 }])
  expect((await overview(joey)).shared).toEqual([])
  await share([])
  expect(await statuses()).toEqual([403, 403, 403])

  await client.v1.me.lists[':id'].$patch({ param: { id }, json: { public: true } }, yugi)
  expect(await statuses()).toEqual([200, 200, 200])
  expect(await ok(await open(id))).toMatchObject({ signedIn: false, list: { owner: 'yugi', mine: false }, entries: [{ cardName: 'Cat' }] })
})

test("following keeps other people's lists at hand for as long as they may be seen", async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  const id = await makeList(yugi, { public: true })
  const param = { id }
  const follow = (as: As) => client.v1.me.following[':id'].$put({ param }, as)
  const following = async () => (await overview(kaiba)).following.map((l) => l.name)
  const setPublic = (value: boolean) => client.v1.me.lists[':id'].$patch({ param, json: { public: value } }, yugi)
  expect((await follow(yugi)).status).toBe(400)
  expect((await follow(kaiba)).status).toBe(200)
  await follow(kaiba)
  expect(await following()).toEqual(['Wanted'])
  expect((await ok(await open(id, kaiba))).list.following).toBe(true)

  await setPublic(false)
  expect(await following()).toEqual([])
  expect((await follow(kaiba)).status).toBe(403)
  await client.v1.me.lists[':id'].people.$put({ param, json: { people: ['kaiba'] } }, yugi)
  expect(await following()).toEqual(['Wanted'])
  expect((await overview(kaiba)).shared).toEqual([]) // not in both places
  await client.v1.me.following[':id'].$delete({ param }, kaiba)
  expect(await following()).toEqual([])
})

test('people become friends when one asks and the other accepts', async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  const friends = async (as: As) => ok(await client.v1.me.friends.$get({}, as))
  const add = (as: As, name: string) => client.v1.me.friends[':name'].$put({ param: { name } }, as)
  const remove = async (as: As, name: string) => ok(await client.v1.me.friends[':name'].$delete({ param: { name } }, as))
  const view = (as: As, name: string) => client.v1.me.friends[':name'].$get({ param: { name } }, as)
  const none = { blocked: [], friends: [], received: [], sent: [], chats: [] }
  expect([(await add(yugi, 'nobody')).status, (await add(yugi, 'yugi')).status]).toEqual([404, 400])

  expect(await ok(await add(yugi, 'Kaiba'))).toEqual({ state: 'sent', username: 'kaiba' })
  expect(await friends(yugi)).toEqual({ ...none, sent: ['kaiba'] })
  expect(await friends(kaiba)).toEqual({ ...none, received: ['yugi'] })
  expect((await view(yugi, 'kaiba')).status).toBe(404)

  // Declined: yugi is not told, and asking again changes nothing for kaiba.
  await remove(kaiba, 'yugi')
  expect(await friends(yugi)).toEqual({ ...none, sent: ['kaiba'] })
  await remove(yugi, 'kaiba')
  expect(await friends(yugi)).toEqual(none)
  await ok(await add(yugi, 'kaiba'))
  expect(await friends(yugi)).toEqual({ ...none, sent: ['kaiba'] })
  expect(await friends(kaiba)).toEqual(none)

  // Once yugi has taken it back there is nothing to accept, so kaiba asks.
  await remove(yugi, 'kaiba')
  expect(await ok(await add(kaiba, 'yugi'))).toMatchObject({ state: 'sent' })
  expect(await friends(yugi)).toEqual({ ...none, received: ['kaiba'] })
  expect(await ok(await add(yugi, 'kaiba'))).toMatchObject({ state: 'friends' })
  expect([(await friends(yugi)).friends, (await friends(kaiba)).friends]).toEqual([['kaiba'], ['yugi']])

  // Friends see each other's public lists, and private ones that were shared with them.
  await makeList(yugi, { name: 'Secret' })
  await makeList(yugi, { name: 'Shared', people: ['kaiba'] })
  await makeList(yugi, { name: 'Public', public: true, game: 'YUGIOH' })
  expect((await ok(await view(kaiba, 'yugi'))).lists.map((l) => l.name)).toEqual(['Shared', 'Public'])
  await remove(kaiba, 'yugi')
  expect([await friends(yugi), await friends(kaiba)]).toEqual([none, none])
  expect((await view(kaiba, 'yugi')).status).toBe(404)
})

test('friends who ask each other at the same time are friends', async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  const add = (as: As, name: string) => client.v1.me.friends[':name'].$put({ param: { name } }, as)
  await Promise.all([add(yugi, 'kaiba'), add(kaiba, 'yugi')])
  expect((await ok(await client.v1.me.friends.$get({}, yugi))).friends).toEqual(['kaiba'])
})

test('friends write to each other, and only friends', async () => {
  const [yugi, kaiba, joey] = [await signIn(), await signIn('kaiba'), await signIn('joey')]
  const { friends } = client.v1.me
  const add = (as: As, name: string) => friends[':name'].$put({ param: { name } }, as)
  const write = (as: As, name: string, text: string) => friends[':name'].messages.$post({ param: { name }, json: { text } }, as)
  const read = (as: As, name: string, before?: string) => friends[':name'].messages.$get({ param: { name }, query: { before } }, as)
  const chats = async (as: As) => (await ok(await friends.$get({}, as))).chats
  const news = async (as: As, cursor?: string) => ok(await client.v1.me.news.$get({ query: { cursor } }, as))
  const start = await news(kaiba)
  expect(start).toEqual({ cursor: '0.0.0.0', notifications: [] })

  await add(yugi, 'kaiba')
  const asked = await news(kaiba, start.cursor)
  expect(asked.notifications).toMatchObject([{ title: 'yugi wants to be your friend' }])
  expect((await write(yugi, 'kaiba', 'Hi')).status).toBe(404)
  await add(kaiba, 'yugi')
  expect((await news(yugi, '0.0.0')).notifications).toMatchObject([{ title: 'kaiba is your friend now' }])

  push.sent = []
  await ok(await client.v1.me.push.$post({ json: { endpoint: 'https://fcm.googleapis.com/fcm/send/k', keys: { p256dh: 'p', auth: 'a' } } }, kaiba))
  expect((await write(yugi, 'kaiba', '  ')).status).toBe(400)
  const first = await ok(await write(yugi, 'kaiba', ' Hello! '))
  expect(first).toMatchObject({ mine: true, text: 'Hello!' })
  await vi.waitFor(() => expect(push.sent).toHaveLength(1))
  const about = { title: 'yugi', body: 'Hello!', url: '/app/yugioh/friends/yugi/chat', tag: 'chat:yugi' }
  expect(JSON.parse(push.sent[0]![1] as string)).toEqual(about)
  expect((await news(kaiba, asked.cursor)).notifications).toEqual([about])

  await ok(await write(kaiba, 'yugi', 'What do you want?'))
  const last = await ok(await write(yugi, 'kaiba', 'Your dragons'))
  expect(await ok(await read(kaiba, 'yugi'))).toMatchObject({
    messages: [{ mine: false, text: 'Hello!' }, { mine: true, text: 'What do you want?' }, { mine: false, text: 'Your dragons' }],
    more: false,
  })
  expect(await chats(kaiba)).toMatchObject([{ name: 'yugi', text: 'Your dragons', mine: false, unread: 2 }])
  expect((await news(kaiba, asked.cursor)).notifications).toMatchObject([{ title: 'yugi (2 messages)', body: 'Your dragons' }])
  await ok(await friends[':name'].read.$put({ param: { name: 'yugi' }, json: { last: last.id } }, kaiba))
  await ok(await friends[':name'].read.$put({ param: { name: 'yugi' }, json: { last: first.id } }, kaiba)) // an older device
  expect(await chats(kaiba)).toMatchObject([{ unread: 0 }])
  expect((await news(kaiba, asked.cursor)).notifications).toEqual([])
  expect(await chats(joey)).toEqual([])
  expect((await read(joey, 'yugi')).status).toBe(404)

  // Only the writer can delete a message.
  const remove = async (as: As, id: number) => ok(await client.v1.me.messages[':id'].$delete({ param: { id: String(id) } }, as))
  await remove(kaiba, first.id)
  expect((await ok(await read(yugi, 'kaiba'))).messages).toHaveLength(3)
  await remove(yugi, first.id)
  expect((await ok(await read(kaiba, 'yugi'))).messages).toHaveLength(2)

  await ok(await friends[':name'].$delete({ param: { name: 'yugi' } }, kaiba))
  expect([(await read(kaiba, 'yugi')).status, (await write(yugi, 'kaiba', 'Hey')).status]).toEqual([404, 404])
  expect(await chats(yugi)).toEqual([])
})

test('long chats come in pages, and nobody can flood one', async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  const { friends } = client.v1.me
  await friends[':name'].$put({ param: { name: 'kaiba' } }, yugi)
  await friends[':name'].$put({ param: { name: 'yugi' } }, kaiba)
  await db.execute(sql`insert into messages (from_id, to_id, text, sent_at)
    select a.id, b.id, i::text as text, 0 from users a, users b, generate_series(1, 60) i where a.username = 'yugi' and b.username = 'kaiba' order by i`)
  const read = async (before?: string) => ok(await friends[':name'].messages.$get({ param: { name: 'yugi' }, query: { before } }, kaiba))
  const page = await read()
  expect([page.messages[0]!.text, page.messages.at(-1)!.text, page.more]).toEqual(['11', '60', true])
  const older = await read(String(page.messages[0]!.id))
  expect([older.messages.map((m) => m.text).join(), older.more]).toEqual(['1,2,3,4,5,6,7,8,9,10', false])

  const statuses = []
  for (let i = 0; i < 31; i++) statuses.push((await friends[':name'].messages.$post({ param: { name: 'yugi' }, json: { text: 'Hi' } }, kaiba)).status)
  expect(new Set(statuses.slice(0, 30))).toEqual(new Set([201]))
  expect(statuses[30]).toBe(429)
})

test('friends see which cards they could trade, from lists they may see and their own collection', async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'mtg:fdn' } })
  const own = async (as: As, cardId: string, delta: number) => ok(await client.v1.me.collection.$post({ json: { cardId, delta } }, as))
  const view = (as: As, name: string) => client.v1.me.friends[':name'].trade.$get({ param: { name }, query: { game: 'MTG' } }, as)
  expect((await view(yugi, 'kaiba')).status).toBe(404)
  await client.v1.me.friends[':name'].$put({ param: { name: 'kaiba' } }, yugi)
  await client.v1.me.friends[':name'].$put({ param: { name: 'yugi' } }, kaiba)

  await own(yugi, 'mtg:fdn:cat', 3)
  await own(yugi, 'mtg:fdn:dog', 1)
  await own(kaiba, 'mtg:fdn:dog', 4) // not on a list, so none of yugi's business
  await addCard(yugi, await makeList(yugi, { type: 'TRADE' }), null, 'Dog')
  await addCard(yugi, await makeList(yugi), null, 'Dog', 2)
  await addCard(yugi, await makeList(yugi), 'mtg:fdn:cat', 'Cat', 1, true)
  const wants = await makeList(kaiba, { public: true })
  await addCard(kaiba, wants, null, 'cat', 2)
  await addCard(kaiba, wants, 'mtg:fdn:dog', 'Dog', 5)
  await addCard(kaiba, await makeList(kaiba), null, 'Cat', 9) // private
  const trades = await makeList(kaiba, { type: 'TRADE', public: true })
  await addCard(kaiba, trades, 'mtg:fdn:cat', 'Cat', 1) // yugi wants a foil one
  expect(await ok(await view(yugi, 'kaiba'))).toMatchObject({
    give: [
      { cardName: 'Dog', quantity: 1, listed: true, card: { setCode: 'FDN' } },
      { cardName: 'Cat', quantity: 2, listed: false },
    ],
    get: [],
  })
  await addCard(kaiba, trades, 'mtg:fdn:cat', 'Cat', 2, true)
  const { get } = await ok(await view(yugi, 'kaiba'))
  expect(get).toMatchObject([{ cardName: 'Cat', foil: true, quantity: 1, listed: true }])
  // To kaiba, yugi's lists are private.
  expect(await ok(await view(kaiba, 'yugi'))).toEqual({ give: [], get: [] })
})

test('a list shows visitors what they own, want and trade of it', async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'mtg:fdn' } })
  const theirs = await makeList(yugi, { type: 'TRADE', public: true })
  await addCard(yugi, theirs, 'mtg:fdn:cat', 'Cat', 1, true)
  await addCard(yugi, theirs, null, 'Dog')
  await client.v1.me.collection.$post({ json: { cardId: 'mtg:fdn:dog', delta: 3 } }, kaiba)
  await addCard(kaiba, await makeList(kaiba), null, 'cat', 2)
  await addCard(kaiba, await makeList(kaiba, { name: 'More' }), 'mtg:fdn:cat', 'Cat')
  await addCard(kaiba, await makeList(kaiba, { type: 'OTHER' }), null, 'Dog')
  expect((await ok(await open(theirs, kaiba))).entries).toMatchObject([
    { cardName: 'Cat', foil: true, want: 3, trade: 0, owned: 0, card: { setCode: 'FDN' } },
    { cardName: 'Dog', want: 0, trade: 0, owned: 3, card: null },
  ])
})

test('old want and trade lists live on, also for phones that still send them', async () => {
  const yugi = await signIn()
  const { rows } = await db.execute<{ id: string }>(sql`select id from users`)
  const old = (entryKey: string, quantity: number, listType = 'WANT') => {
    const cardId = entryKey.startsWith('any:') ? null : entryKey
    return { entryKey, listType, foil: false, cardId, cardName: 'Cat', game: 'MTG', quantity, updatedAt: 5 }
  }
  await db.execute(sql`update users set rev = 7`)
  for (const [key, data] of [['WANT|false|mtg:fdn:cat', old('mtg:fdn:cat', 2)], ['WANT|false|any:MTG:cat', old('any:MTG:cat', 1)], ['TRADE|false|mtg:fdn:dog', null]] as const) {
    await db.execute(sql`insert into user_items values (${rows[0]!.id}, 'list', ${key}, ${data && JSON.stringify(data)}::jsonb, 7)`)
  }
  const migration = readFileSync('migrations/0001_lists.sql', 'utf8').split('--> statement-breakpoint')
  for (const statement of migration.slice(-3)) await db.execute(sql.raw(statement))

  const { own } = await overview(yugi)
  expect(own).toMatchObject([{ name: 'Want list', type: 'WANT', public: false, cards: 3 }])
  // Everything arrives as a change on a device that was up to date.
  const { items } = await sync(yugi, { since: 7, changes: [] })
  const { id } = own[0]!
  expect(items).toHaveLength(3)
  expect(items).toContainEqual({
    kind: 'list_card',
    key: `${id}|false|mtg:fdn:cat`,
    data: { listId: id, entryKey: 'mtg:fdn:cat', foil: false, cardId: 'mtg:fdn:cat', cardName: 'Cat', quantity: 2, updatedAt: 5 },
  })

  await client.v1.me.lists[':id'].$patch({ param: { id }, json: { name: 'Mine' } }, yugi)
  await sync(yugi, {
    since: 8,
    changes: [
      { kind: 'list', key: 'WANT|false|mtg:fdn:cat', data: old('mtg:fdn:cat', 4) as never },
      { kind: 'list', key: 'WANT|false|any:MTG:cat', data: null },
      { kind: 'list', key: 'TRADE|false|mtg:fdn:dog', data: old('mtg:fdn:dog', 1, 'TRADE') as never },
    ],
  })
  expect((await overview(yugi)).own).toMatchObject([{ id, name: 'Mine', cards: 4 }, { name: 'Trade list', cards: 1 }])
})

test('card names are found with words left out, cut short or misspelled', async () => {
  const find = async (game: 'MTG' | 'YUGIOH', q: string) =>
    (await ok(await client.v1.catalog.search.$get({ query: { game, q } }))).names
  expect(await find('YUGIOH', 'destiny hero overlord')).toEqual(['Destiny HERO - Doom Overlord'])
  expect((await find('YUGIOH', 'overlord'))[0]).toBe('Overlord Exchange')
  expect(await find('YUGIOH', 'destny heor doom')).toHaveLength(2)
  expect(await find('MTG', 'lightnign bolt')).toEqual(['Lightning Bolt'])
  expect(fetchMock).toHaveBeenCalledTimes(2) // each game's names once
})

test('cards are found with a picture and the copies the user has', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  const names = ['Destiny HERO - Doom Overlord', 'Destiny HERO - Unprinted']
  await db.insert(cardNames).values({ game: 'YUGIOH', names }).onConflictDoUpdate({ target: cardNames.game, set: { names } })
  const query = { game: 'YUGIOH' as const, q: 'destiny hero' }
  const doom = { name: 'Destiny HERO - Doom Overlord', cardType: 'Fusion Monster', imageUrl: 'https://img/doom.jpg' }

  // One that was never printed has nothing to open.
  expect((await ok(await client.v1.catalog.cards.$get({ query }))).cards).toEqual([doom])
  await client.v1.me.collection.$post({ json: { cardId: 'ygo:DP:7', delta: 2 } }, yugi)
  expect((await ok(await client.v1.me.cards.$get({ query }, yugi))).cards).toEqual([{ ...doom, owned: 2 }])
})

test('a shared list can be read without an account', async () => {
  await client.v1.catalog.sets.$get({ query: {} })
  const lines = [
    { name: '', setCode: 'fdn', collectorNumber: '7' },
    { name: 'Dog', setCode: null, collectorNumber: null },
    { name: '', setCode: 'XXX', collectorNumber: '1' },
  ]
  const { entries } = await ok(await client.v1.catalog['shared-list'].$post({ json: { game: 'MTG', lines } }))
  expect(entries.map((e) => e.name)).toEqual(['Cat', 'Dog', 'XXX #1'])
  expect(entries[0]).not.toHaveProperty('owned')
})

test('unique mode counts all printings of a card in a set as one', async () => {
  const yugi = await signIn()
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'mtg:fdn' } })
  await db.execute(sql`update cards set name = 'Cat' where id = 'mtg:fdn:dog'`)
  for (const cardId of ['mtg:fdn:cat', 'mtg:fdn:dog']) await client.v1.me.collection.$post({ json: { cardId, delta: 1 } }, yugi)
  const progress = async (unique?: 'true') => {
    const { sets } = await ok(await client.v1.me.sets.$get({ query: { game: 'MTG', unique } }, yugi))
    return [sets[0]!.collected, sets[0]!.cardCount]
  }
  expect(await progress()).toEqual([2, 2])
  expect(await progress('true')).toEqual([1, 1])
})

test('daily jobs need the cron secret, and tell how they went', async () => {
  expect((await app.request('/cron/catalog')).status).toBe(401)
  expect((await cron('unknown')).status).toBe(404)
  expect((await cron('catalog')).status).toBe(200)

  const status = async () => {
    const { ok: isWell, jobs } = await ok(await client.v1.status.$get())
    return { isWell, done: jobs.filter((job) => job.ok).map((job) => job.name) }
  }
  expect(await status()).toEqual({ isWell: false, done: ['catalog'] })
  // One that fails says so, and does not keep the others from running.
  const prices = upstream['price_guide_1.json']
  delete upstream['price_guide_1.json']
  expect((await cron('magic-prices')).status).toBe(502)
  expect((await cron('values')).status).toBe(200)
  upstream['price_guide_1.json'] = prices
  expect(await status()).toEqual({ isWell: false, done: ['catalog', 'values'] })
  await db.execute(sql`insert into job_runs (name, started_at, succeeded_at)
    select name, now(), now() from unnest(${sql.param(Object.keys(JOBS))}::text[]) name on conflict (name) do update set succeeded_at = now()`)
  expect((await status()).isWell).toBe(true)
  await db.execute(sql`update job_runs set succeeded_at = now() - interval '2 days' where name = 'alerts'`)
  expect((await status()).isWell).toBe(false)
})

test('a scanned card is identified by its printed code alone', async () => {
  await client.v1.catalog.sets.$get({ query: {} })
  const scan = async (game: 'YUGIOH' | 'MTG', ...texts: string[]) => {
    const lines = texts.map((text, i) => ({ text, x: 0, y: i * 10, height: 8 }))
    const { name, status, printing } = await ok(await client.v1.catalog.scan.$post({ json: { game, lines } }))
    return [name, status, printing?.card.id]
  }
  const nothing = ['', 'review', undefined]
  expect(await scan('YUGIOH', 'SDBE-DE001')).toEqual(['Blue-Eyes White Dragon', 'ready', BLUE_EYES])
  // Misread, and next to the text of the card.
  expect(await scan('YUGIOH', 'Destiny Draw', '5DBE-L:N0O1')).toEqual(['Blue-Eyes White Dragon', 'ready', BLUE_EYES])
  // A second number in the same set, which only YGOPRODeck knows.
  expect(await scan('YUGIOH', 'SDBE-044')).toEqual(['Blue-Eyes White Dragon', 'ready', BLUE_EYES])
  expect(await scan('YUGIOH', 'Blue-Eyes White Dragon', 'SDBE-EN099')).toEqual(nothing)
  expect(await scan('YUGIOH', 'Blue-Eyes White Dragon')).toEqual(nothing)

  expect(await scan('MTG', 'C 0007', 'FDN • EN')).toEqual(['Cat', 'ready', 'mtg:fdn:cat'])
  expect(await scan('MTG', 'Cat', 'Creature')).toEqual(nothing)
})

test('a card that a set has in several rarities', async () => {
  const yugi = await signIn()
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  // The general address below would match first.
  const before = { ...upstream }
  for (const key of Object.keys(upstream)) delete upstream[key]
  const pick = (rows: { id: string; collectorNumber: string; rarity: string }[]) => rows.map((c) => [c.id, c.collectorNumber, c.rarity])
  const card = (id: number, name: string, ...rarities: string[]) => ({
    id, name, type: 'Effect Monster',
    card_sets: rarities.map((set_rarity) => ({ set_name: "Duelist's Pack", set_code: `DP-EN0${id}`, set_rarity })),
  })
  try {
    const promo = { ...card(45, 'Promo', 'Ultra Rare'), card_sets: [{ set_name: "Duelist's Pack Premiere! promotional card", set_code: 'DP-ENPP1', set_rarity: 'Ultra Rare' }] }
    upstream['cardset=Duelist\'s%20Pack%20Premiere!'] = { data: [promo] }
    upstream['cardset=Duelist\'s%20Pack'] = {
      data: [
        card(41, 'Ecclesia', 'Secret Rare', 'New', 'Starlight Rare'),
        card(42, 'Fallen', 'Starlight Rare', 'Secret Rare', 'Secret Rare'),
        card(43, 'Trap', 'Common', 'Short Print', '3'),
        card(44, 'Mystery', 'New'),
      ],
    }
    Object.assign(upstream, before)
    // Known from before, by the rarity it was added with, and by another number of the same card.
    await db.execute(sql`insert into cards values ('ygo:DP:40', 'ygo:DP', 'YUGIOH', 'Ecclesia', 'DP-EN041', 'Starlight Rare', '', '', '', null)`)
    await db.execute(sql`update sets set loaded_official_count = null, loaded_count = 1, products = array['Duelist''s Pack', 'Duelist''s Pack Premiere! promotional card'] where id = 'ygo:DP'`)
    await ok(await client.v1.me.collection.$post({ json: { cardId: 'ygo:DP:40', delta: 1 } }, yugi))
    await catalog.reloadOwnedSets()
    const { cards } = await ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:DP' } }))
    expect(pick(cards).filter(([, number]) => number! >= 'DP-EN041')).toEqual([
      ['ygo:DP:40', 'DP-EN041', 'Starlight Rare'],
      ['ygo:DP:40-secret-rare', 'DP-EN041', 'Secret Rare'],
      ['ygo:DP:42', 'DP-EN042', 'Secret Rare'],
      ['ygo:DP:42-starlight-rare', 'DP-EN042', 'Starlight Rare'],
      ['ygo:DP:43', 'DP-EN043', 'Common'],
      ['ygo:DP:44', 'DP-EN044', 'New'],
      ['ygo:DP:45', 'DP-ENPP1', 'Ultra Rare'], // given away before the set came out
    ])

    // The code does not tell which rarity it is.
    const lines = [{ text: 'DP-EN041', x: 0, y: 0, height: 8 }]
    const scanned = await ok(await client.v1.catalog.scan.$post({ json: { game: 'YUGIOH', lines } }))
    expect([scanned.printing?.card.id, pick(scanned.rarities.map((p) => p.card)).map(([id]) => id)]).toEqual([
      'ygo:DP:40', ['ygo:DP:40', 'ygo:DP:40-secret-rare'],
    ])
    const text = 'Quantity,Name,Collector number,Rarity\n1,Ecclesia,DP-EN041,Secret Rare\n2,Ecclesia,DP-EN041,\n'
    const read = await ok(await client.v1.catalog.import.$post({ json: { game: 'YUGIOH', text } }))
    expect(read.cards.map((c) => [c.card.id, c.quantity])).toEqual([['ygo:DP:40-secret-rare', 1], ['ygo:DP:40', 2]])
  } finally {
    for (const key of Object.keys(upstream)) delete upstream[key]
    Object.assign(upstream, before)
    await db.execute(sql`delete from cards where id like 'ygo:DP:4%' and id not like 'ygo:DP:45809008%'`)
    await db.execute(sql`update sets set loaded_official_count = null, loaded_count = null, products = array['Duelist''s Pack'] where id = 'ygo:DP'`)
  }
})

test('a deck has its copies in the right rarity, without the bonus cards, and so do those who added it before', async () => {
  const yugi = await signIn()
  const name = 'Legendary Test Decks'
  const before = { ...upstream }
  for (const key of Object.keys(upstream)) delete upstream[key]
  const card = (id: number, title: string, ...rarities: string[]) => ({
    id, name: title, type: 'Effect Monster',
    card_sets: rarities.map((set_rarity) => ({ set_name: name, set_code: `LTST-EN0${id}`, set_rarity })),
  })
  const elsewhere = { set_name: name, set_code: 'LTST-EN099', set_rarity: 'Common' }
  const ash = card(15, 'Ash', '3')
  upstream['cardset=Legendary%20Test%20Decks'] = {
    data: [
      card(11, 'Taketomborg', '2', 'Secret Rare', 'Starlight Rare', 'Ultra Rare'),
      card(12, 'Seer', '3', 'Starlight Rare', 'Secret Rare'),
      card(13, 'Tiger King', 'Secret Rare'),
      card(14, 'New One', 'New', 'Ultra Rare'),
      { ...ash, card_sets: [...ash.card_sets, elsewhere] },
      card(16, 'Preview', 'Common', 'Secret Rare', 'Quarter Century Secret Rare'),
    ],
  }
  Object.assign(upstream, before)
  const id = 'precon:ygo:set:LTST'
  const add = (delta: 1 | -1) => client.v1.me.precons[':id'].owned.$post({ param: { id }, json: { delta } }, yugi).then(ok)
  const owned = async () => {
    const { rows } = await db.execute<{ key: string; n: number }>(sql`
      select key, (data->>'quantity')::int n from user_items where key like 'ygo:LTST:%' and data is not null order by key`)
    return Object.fromEntries(rows.map((r) => [r.key.slice(9), r.n]))
  }
  const contents = {
    '11': 2, '11-ultra-rare': 1, '12': 3, '13': 1, '14': 1, '15': 4, '16': 1,
  }
  const times = (n: number) => Object.fromEntries(Object.entries(contents).map(([key, value]) => [key, value * n]))
  try {
    await db.execute(sql`insert into sets (id, game, code, name, release_date, official_count, loaded_official_count, loaded_count, set_type, products)
      values ('ygo:LTST', 'YUGIOH', 'LTST', ${name}, '2026-01-01', 6, 6, 2, 'Legendary Decks', array[${name}])`)
    await db.execute(sql`insert into precons (id, game, name, category, release_year, set_code, description, cards_loaded)
      values (${id}, 'YUGIOH', ${name}, 'Legendary Decks', 2026, 'LTST', '', true)`)
    await db.execute(sql`insert into cards values ('ygo:LTST:11', 'ygo:LTST', 'YUGIOH', 'Taketomborg', 'LTST-EN011', 'Starlight Rare', '', '', '', null),
      ('ygo:LTST:12', 'ygo:LTST', 'YUGIOH', 'Seer', 'LTST-EN012', '3', '', '', '', null)`)
    await db.execute(sql`insert into precon_cards values (${id}, 'ygo:LTST:11', 1), (${id}, 'ygo:LTST:12', 1)`)
    await add(1)
    await add(1)
    expect(await owned()).toEqual({ '11': 2, '12': 2 })
    // What the migration does.
    await db.execute(sql`update sets set loaded_official_count = null where id = 'ygo:LTST'`)
    await db.execute(sql`update precons set cards_loaded = false where id = ${id}`)
    await catalog.reloadOwnedSets()
    expect(await owned()).toEqual(times(2))
    await catalog.reloadOwnedSets()
    expect(await owned()).toEqual(times(2))
    const { cards } = await ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:LTST' } }))
    expect(cards.filter((c) => c.name === 'Taketomborg').map((c) => [c.id, c.rarity])).toEqual([
      ['ygo:LTST:11', 'Common'], ['ygo:LTST:11-secret-rare', 'Secret Rare'],
      ['ygo:LTST:11-starlight-rare', 'Starlight Rare'], ['ygo:LTST:11-ultra-rare', 'Ultra Rare'],
    ])
    await add(1)
    expect(await owned()).toEqual(times(3))
    for (let i = 0; i < 3; i++) await add(-1)
    expect(await owned()).toEqual({})
  } finally {
    for (const key of Object.keys(upstream)) delete upstream[key]
    Object.assign(upstream, before)
    await db.execute(sql`delete from precons where id = ${id}`)
    await db.execute(sql`delete from cards where set_id = 'ygo:LTST'`)
    await db.execute(sql`delete from sets where id = 'ygo:LTST'`)
    await db.execute(sql`delete from user_items where key like '%LTST%'`)
  }
})

test('a foreign card is shown in English', async () => {
  await client.v1.catalog.sets.$get({ query: {} })
  const image = (id: number) => ({ id, image_url: `https://img/${id}.jpg`, image_url_small: 'https://img/small.jpg' })
  const dragon = { data: [{ id: 89631139, name: 'Blue-Eyes White Dragon', card_images: [image(89631139), image(89631140)] }] }
  // The whole deck above is asked for by an address that begins the same.
  const before = { ...upstream }
  for (const key of Object.keys(upstream)) delete upstream[key]
  Object.assign(upstream, { 'cardinfo.php?id=89631140': dragon, ...before })
  const find = async (...texts: string[]) => {
    const lines = texts.map((text) => ({ text, x: 0, y: 0, height: 8 }))
    return (await ok(await client.v1.catalog.scan.english.$post({ json: { lines } }))).card
  }
  try {
    // Another artwork shows as it is.
    expect(await find('89631140')).toEqual({ name: 'Blue-Eyes White Dragon', imageUrl: 'https://img/89631140.jpg' })
    expect(await find('12345678')).toBeNull()
    expect(await find('SDBE-JP001')).toBeNull() // may be another card than SDBE-EN001
    for (const key of Object.keys(upstream)) if (key.includes('cardinfo.php?id=')) delete upstream[key]
    Object.assign(upstream, { 'cardinfo.php?id=89631139': dragon })
    const all = upstream['api/v7/cardinfo.php']
    delete upstream['api/v7/cardinfo.php'] // matches everything
    upstream['api/v7/cardinfo.php'] = all
    expect(await find('Blauäugiger w. Drache', 'SDBE-DE001')).toEqual({ name: 'Blue-Eyes White Dragon', imageUrl: 'https://img/89631139.jpg' })
  } finally {
    for (const key of Object.keys(upstream)) delete upstream[key]
    Object.assign(upstream, before)
  }
})

test('the Cardmarket pages of a card', async () => {
  const find = async (cardId: string) => ok(await client.v1.catalog.cardmarket.$get({ query: { cardId } }))
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await ok(await client.v1.catalog.printings.$get({ query: { game: 'YUGIOH', name: 'Destiny Draw' } }))
  const site = 'https://www.cardmarket.com/en/YuGiOh/Products'

  // Several versions in one set, named after the rarities they are sold in.
  expect(await find('ygo:DP:45809008')).toEqual({
    name: 'Destiny Draw',
    searchUrl: `${site}/Search?searchString=Destiny%20Draw`,
    versions: [
      { url: `${site}?idProduct=11`, setName: "Duelist's Pack", number: 1, rarity: 'Rare', price: 0.1 },
      { url: `${site}?idProduct=12`, setName: "Duelist's Pack", number: 2, rarity: 'Ultimate Rare', price: 5.5 },
    ],
  })
  // From a card itself, which says its rarity.
  const ultimate = 'ygo:DP:45809008-ultimate-rare'
  const only = await ok(await client.v1.catalog.cardmarket.$get({ query: { cardId: ultimate, exact: '1' } }))
  expect(only.versions.map((v) => v.rarity)).toEqual(['Ultimate Rare'])
  const cards = ['ygo:DP:45809008', ultimate].map((cardId) => ({ cardId, name: 'Destiny Draw', foil: false }))
  const { prices } = await ok(await client.v1.catalog.prices.$post({ json: { game: 'YUGIOH', cards } }))
  expect(prices).toEqual([{ amount: 0.1, from: false }, { amount: 5.5, from: false }])
  expect((await find('ygo:SDBE:45809008')).versions).toEqual([
    { url: `${site}?idProduct=13`, setName: 'Structure Deck: Blue-Eyes', number: null, rarity: 'Common', price: null },
  ])

  const id = 'mtg:fdn:11111111-1111-1111-1111-111111111111'
  await db.execute(sql`insert into cards values (${id}, 'mtg:fdn', 'MTG', 'Cat Collector', '004', 'Uncommon', '', '', '', null)`)
  expect((await find(id)).versions.map((v) => v.url)).toEqual(['https://www.cardmarket.com/en/Magic/Products?idProduct=795556'])
  expect((await client.v1.catalog.cardmarket.$get({ query: { cardId: 'ygo:NO:1' } })).status).toBe(404)
})

test('collections and lists show what cards cost: that printing, or the cheapest version', async () => {
  const yugi = await signIn()
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await refreshMagicPrices()
  const cat = 'mtg:fdn:11111111-1111-1111-1111-111111111111'
  await db.execute(sql`insert into cards values
    (${cat}, 'mtg:fdn', 'MTG', 'Cat Collector', '004', 'Uncommon', '', '', '', null),
    ('ygo:DP:45809008', 'ygo:DP', 'YUGIOH', 'Destiny Draw', 'DP05-EN022', 'Rare', '', '', '', null)`)
  for (const cardId of [cat, 'ygo:DP:45809008']) {
    await ok(await client.v1.me.collection.$post({ json: { cardId, delta: 1 } }, yugi))
  }
  const owned = async (game: 'MTG' | 'YUGIOH') => (await ok(await client.v1.me.collection.$get({ query: { game } }, yugi))).cards[0]!.price
  expect(await owned('MTG')).toEqual({ amount: 0.25, from: false })
  // Sold in two rarities, and the collection does not know which one this is.
  expect(await owned('YUGIOH')).toEqual({ amount: 0.1, from: true })

  const id = await makeList(yugi, { public: true })
  await ok(await addCard(yugi, id, null, 'Cat Collector'))
  await ok(await addCard(yugi, id, cat, 'Cat Collector', 1, true))
  const { entries } = await ok(await open(id))
  // Not the one from a World Championship deck, which may not be played.
  expect(entries.map((e) => e.price)).toEqual([{ amount: 0.2, from: true }, { amount: 2, from: false }])

  const cards = [
    { cardId: null, name: 'Destiny Draw', foil: false },
    { cardId: 'custom:ygo:1:1', name: 'destiny draw', foil: false },
    { cardId: null, name: 'No Such Card', foil: false },
  ]
  const { prices } = await ok(await client.v1.catalog.prices.$post({ json: { game: 'YUGIOH', cards } }))
  expect(prices).toEqual([{ amount: 0.1, from: true }, { amount: 0.1, from: true }, null])

  const ofSet = await ok(await client.v1.catalog.sets[':id'].prices.$get({ param: { id: 'mtg:fdn' } }))
  expect(ofSet.prices[cat]).toEqual({ amount: 0.25, from: false })
  expect((await client.v1.catalog.sets[':id'].prices.$get({ param: { id: 'mtg:none' } })).status).toBe(404)
})

test('the value of a collection is kept daily, and says what changed it', async () => {
  const yugi = await signIn()
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await refreshMagicPrices()
  const [cat, dog] = ['mtg:fdn:11111111-1111-1111-1111-111111111111', 'mtg:fdn:dog']
  await db.execute(sql`insert into cards values
    (${cat}, 'mtg:fdn', 'MTG', 'Cat Collector', '004', 'Uncommon', '', '', '', null),
    (${dog}, 'mtg:fdn', 'MTG', 'Dog', '008', 'Rare', '', '', '', null)`)
  const add = async (cardId: string, delta: number) => ok(await client.v1.me.collection.$post({ json: { cardId, delta } }, yugi))
  const get = async (days?: string) => ok(await client.v1.me.portfolio.$get({ query: { game: 'MTG', days } }, yugi))
  await add(cat, 4)
  await add(dog, 1)

  const day = (ago: number) => new Date(Date.now() - ago * 24 * 3600_000).toISOString().slice(0, 10)
  const first = await get()
  expect(first).toMatchObject({ value: 1, copies: 5, unpriced: 1, history: [{ day: day(0), value: 1 }], change: null })
  expect(first.top).toMatchObject([{ card: { id: cat, quantity: 4 }, worth: 1 }, { card: { id: dog, price: null }, worth: 0 }])

  // Three copies then, at other prices, and a card that was sold since.
  const { id: userId } = (await ok(await client.v1.me.$get({}, yugi)))
  const past = (ago: number, price: number) => ({
    userId, game: 'MTG' as const, day: day(ago), copies: 4, value: 3 * price + 1,
    cards: { [cat]: [3, price], 'mtg:fdn:sold': [1, 1] } as Record<string, [number, number]>,
  })
  await db.insert(portfolioDays).values([past(40, 0.5), past(9, 0.1), past(3, 0.2)])
  const week = await get('7')
  expect(week.history).toEqual([{ day: day(9), value: 1.3 }, { day: day(3), value: 1.6 }, { day: day(0), value: 1 }])
  expect(week.change).toEqual({ total: -0.3, prices: 0.45, cards: -0.75 })
  expect(week.gained).toMatchObject([{ card: { id: cat }, from: 0.1, to: 0.25, change: 0.45 }])
  expect(week.lost).toEqual([])
  const all = await get()
  expect(all.history).toHaveLength(4)
  expect(all.lost).toMatchObject([{ from: 0.5, change: -0.75 }])

  // The daily job records everybody, whether they come by or not.
  await db.delete(portfolioDays)
  expect((await cron('values')).status).toBe(200)
  expect(await db.select().from(portfolioDays)).toMatchObject([{ userId, game: 'MTG', value: 1, copies: 5, cards: { [cat]: [4, 0.25] } }])
})

const meta = client.v1.catalog.meta
const count = (part: string) => fetchMock.mock.calls.filter(([url]) => String(url).includes(part)).length
/** Makes everything that was read about tournament decks two days old. */
const age = () => db.execute(sql`update meta_pages set fetched_at = now() - interval '2 days'`)

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600_000).toISOString().slice(0, 10)
const CAT = 'mtg:fdn:11111111-1111-1111-1111-111111111111'
async function catWithPrice() {
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await refreshMagicPrices()
  await db.execute(sql`insert into cards values (${CAT}, 'mtg:fdn', 'MTG', 'Cat Collector', '004', 'Uncommon', '', '', '', null)`)
}
const setCatPrice = (price: number) => db.update(magicProducts).set({ price })

test('the price of a card is kept from when someone has it or opens it', async () => {
  const yugi = await signIn()
  await catWithPrice()
  const get = async () => ok(await client.v1.me.cards[':id'].prices.$get({ param: { id: CAT } }, yugi))
  expect(await get()).toEqual({
    price: { amount: 0.25, from: false }, week: null, month: 0.3, history: [{ day: daysAgo(0), value: 0.25 }],
  })
  await recordPrices()
  expect(await db.select().from(cardPrices)).toEqual([{ cardId: CAT, day: daysAgo(0), price: 0.25 }])

  await db.update(cardPrices).set({ day: daysAgo(4), price: 2 })
  await db.insert(cardPrices).values({ cardId: CAT, day: daysAgo(1), price: 0.25 })
  await recordPrices() // the same as yesterday
  expect(await db.$count(cardPrices)).toBe(2)
  expect((await get()).history.map((h) => h.value)).toEqual([2, 2, 2, 0.25, 0.25])
  expect((await client.v1.me.cards[':id'].prices.$get({ param: { id: 'mtg:fdn:none' } }, yugi)).status).toBe(404)
})

test('people are told when a card they have or want changed by their percentage', async () => {
  push.sent = []
  const yugi = await signIn()
  await catWithPrice()
  await setCatPrice(10)
  await ok(await client.v1.me.collection.$post({ json: { cardId: CAT, delta: 1 } }, yugi))
  await addCard(yugi, await makeList(yugi), null, 'Cat Collector')
  await addCard(yugi, await makeList(yugi, { type: 'TRADE' }), CAT, 'Cat Collector')
  const set = (collection: number | null, wants: number | null) => client.v1.me.alerts.$put({ json: { collection, wants } }, yugi)
  const get = async () => ok(await client.v1.me.alerts.$get({}, yugi))
  const news = async (after: number) => ok(await client.v1.me.alerts.news.$get({ query: { after: String(after) } }, yugi))
  const target = (endpoint: string) => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } })
  expect(await get()).toMatchObject({ collection: null, wants: null, alerts: [] })
  expect((await set(0, null)).status).toBe(400)
  await ok(await set(20, null))
  expect((await client.v1.me.push.$post({ json: target('https://10.0.0.1/') }, yugi)).status).toBe(400)
  await ok(await client.v1.me.push.$post({ json: target('https://fcm.googleapis.com/fcm/send/1') }, yugi))

  await setCatPrice(11.9)
  await sendAlerts()
  expect(await get()).toMatchObject({ alerts: [] })
  // Little by little, but by now 20% since it was first watched.
  await setCatPrice(12)
  await sendAlerts()
  await sendAlerts()
  const { alerts, pushKey } = await get()
  expect(alerts).toMatchObject([{ source: 'COLLECTION', cardName: 'Cat Collector', from: 10, to: 12, card: { id: CAT, quantity: 1 } }])
  expect(push.sent).toHaveLength(1)
  const message = { title: 'Cat Collector is up 20%', body: '€10.00 → €12.00, in your collection', url: '/app/mtg/value', tag: 'prices' }
  expect(JSON.parse(push.sent[0]![1] as string)).toEqual(message)
  expect(push.sent[0]![2]).toMatchObject({ vapidDetails: { publicKey: pushKey } })
  expect(await news(0)).toEqual({ last: alerts[0]!.id, notification: message })
  expect(await news(alerts[0]!.id)).toEqual({ last: alerts[0]!.id, notification: null })

  // A list of wants, in any version. The browser has gone meanwhile.
  await ok(await set(null, 50))
  await setCatPrice(6)
  push.fail = 410
  await sendAlerts()
  push.fail = undefined
  expect((await get()).alerts).toMatchObject([{ source: 'WANTS', to: 6, card: null }, { source: 'COLLECTION' }])
  expect(await db.$count(pushSubscriptions)).toBe(0)

  // Cents are no news.
  await setCatPrice(0.1)
  await set(null, null)
  await set(null, 1)
  await setCatPrice(0.5)
  await sendAlerts()
  expect((await get()).alerts).toHaveLength(2)
})

test('the top archetypes and their decks are read once a day, and kept when that fails', async () => {
  const first = await ok(await meta.$get({ query: {} }))
  expect(first).toEqual({
    since: '2026-12-04',
    total: 100,
    archetypes: [
      { name: 'Blue-Eyes', decks: 40, imageUrl: 'https://banishd-api.vercel.app/v1/pictures/89631139.jpg' },
      { name: "Duelist's HERO", decks: 10, imageUrl: null },
    ],
  })
  const { decks } = await ok(await meta.decks.$get({ query: { archetype: 'Blue-Eyes' } }))
  expect(decks.map((d) => d.id)).toEqual(['blue-eyes-turbo-7', 'new-8'])
  expect(decks[0]).toMatchObject({ player: 'Seto K.', placement: 'Winner', players: 41, played: '4 days ago' })
  expect((await meta.decks.$get({ query: { archetype: 'Nothing' } })).status).toBe(404)
  await ok(await meta.$get({ query: {} }))
  expect([count('getTopArchetypes'), count('getDecks')]).toEqual([1, 1])

  await age()
  const answer = upstream['getTopArchetypes.php']
  upstream['getTopArchetypes.php'] = { error: 'Changed' }
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    expect(await ok(await meta.$get({ query: {} }))).toEqual(first)
    await vi.waitFor(() => expect(log).toHaveBeenCalled())
    expect(await ok(await meta.$get({ query: {} }))).toEqual(first)
  } finally {
    upstream['getTopArchetypes.php'] = answer
    log.mockRestore()
  }
})

test('tournament decks are filtered by place, time and banlist, and sorted', async () => {
  const results = async (query: Record<string, string>) => ok(await meta.results.$get({ query }))
  const all = await results({})
  expect(all).toMatchObject({ total: 4, matching: 4 }) // the same two decks for both archetypes
  expect(all.archetypes.map((a) => [a.name, a.decks])).toEqual([['Blue-Eyes', 2], ["Duelist's HERO", 2]])
  expect(count('getDecks')).toBe(2)
  const ids = async (query: Record<string, string>) => (await results({ archetype: 'Blue-Eyes', ...query })).decks.map((d) => d.id)
  expect(await ids({ sort: 'new' })).toEqual(['new-8', 'blue-eyes-turbo-7']) // without a date, it counts as from today
  expect(await ids({ sort: 'place' })).toEqual(['blue-eyes-turbo-7', 'new-8'])
  expect(await ids({ sort: 'players' })).toEqual(['blue-eyes-turbo-7', 'new-8'])
  expect(await ids({ top: '1' })).toEqual(['blue-eyes-turbo-7'])
  expect(await ids({ days: '3' })).toEqual(['new-8'])
  expect(await ids({ q: 'seto' })).toEqual(['blue-eyes-turbo-7'])
  expect(await ids({ offset: '1' })).toEqual(['blue-eyes-turbo-7'])
  expect(await ids({ archetype: 'Nothing' })).toEqual([])
  expect(count('getDecks')).toBe(2)

  const { banlists } = await ok(await meta.banlists.$get())
  expect(banlists.slice(0, 2)).toEqual([{ since: '2026-10-19', until: null }, { since: '2026-09-21', until: '2026-10-18' }])
  expect((await meta.results.$get({ query: { banlist: '2020-01-01' } })).status).toBe(404)
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  // An answer for other days than those asked for is not taken for the right one.
  expect((await meta.results.$get({ query: { banlist: '2026-09-21' } })).status).toBe(502)
  log.mockRestore()
  const answer = upstream['getTopArchetypes.php']
  upstream['getTopArchetypes.php'] = { ...(answer as object), dateCutoffStart: '2026-09-21', dateCutoffEnd: '2026-10-18' }
  try {
    expect((await results({ banlist: '2026-09-21' })).total).toBe(4)
    await age()
    await results({ banlist: '2026-09-21' })
    expect(count('getDecks')).toBe(4) // what is over is read once
  } finally {
    upstream['getTopArchetypes.php'] = answer
  }
})

test('the day and the place of a tournament deck are read from words', () => {
  const now = new Date('2026-12-26T12:00:00Z')
  expect(['4 days ago', '1 week ago', '2 months ago', '5 hours ago', '20 December', '28 December', ''].map((p) => dayOf(p, now))).toEqual([
    '2026-12-22', '2026-12-19', '2026-10-27', '2026-12-26', '2026-12-20', '2025-12-28', '2026-12-26',
  ])
  expect(['Winner', 'Runner-Up', '2nd', 'Top 8', 'Top 32'].map(placeOf)).toEqual([1, 2, 2, 8, 32])
})

test('Magic tournament decks come from TopDeck.gg, once there is a key', async () => {
  const as = await signIn()
  expect(await ok(await meta.formats.$get())).toEqual({ formats: [] })
  expect((await meta.$get({ query: { format: 'EDH' } })).status).toBe(404)
  vi.stubEnv('TOPDECK_API_KEY', 'fill-me-in')
  expect(await ok(await meta.formats.$get())).toEqual({ formats: [] })
  vi.stubEnv('TOPDECK_API_KEY', 'secret')

  const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Player ${i}`, id: `p${i}` }))
  const named = [
    { name: 'Ann', id: 'ann', leader: 'Kraum / Tymna' },
    { name: 'Bo', id: 'bo', leader: 'Cat Collector' },
    { name: 'Cy', id: 'cy' }, // has not said what they played
    { name: 'Di', id: 'di', leader: 'Kraum / Tymna' },
    { name: 'Ed', id: 'ed', leader: 'Not in the top' },
  ]
  const start = Date.UTC(2026, 11, 20) / 1000
  const added = {
    'topdeck.gg/api/v2/tournaments/old/players/di': { decklist: 'https://example.com/deck' },
    'topdeck.gg/api/v2/tournaments/new/players/ann': {
      deckObj: {
        metadata: { game: 'Magic: The Gathering' },
        Commanders: { 'Cat Collector': { id: 'x', count: 1 } },
        Mainboard: { 'Sol Ring': { count: 1 }, 'Unheard Of': { count: 2 } },
      },
    },
    'topdeck.gg/api/v2/tournaments/new/players/bo': { decklist: '~~Commanders~~\n1 Cat Collector\n\n~~Mainboard~~\n1x Sol Ring\n7 Plains' },
    'topdeck.gg/api/v2/tournaments': [
      { TID: 'old', tournamentName: 'Old', startDate: start - 86400, topCut: 0, standings: [named[3], ...seats(15)] },
      { TID: 'new', tournamentName: 'New', startDate: start, topCut: 3, standings: [...named, ...seats(15)] },
      { TID: 'team', isTeamEvent: true, startDate: start, standings: [{ id: 'x', leader: 'Team' }, ...seats(20)] },
    ],
  }
  Object.assign(upstream, added)
  const collection = upstream['cards/collection']
  upstream['cards/collection'] = {
    data: [
      { id: 'cc', set: 'fdn', name: 'Cat Collector', type_line: 'Legendary Creature', image_uris: { normal: 'https://img/cc.jpg' } },
      { id: 'sr', set: 'fdn', name: 'Sol Ring', type_line: 'Artifact' },
    ],
  }
  try {
    const found = await ok(await meta.$get({ query: { format: 'EDH' } }))
    expect(found).toMatchObject({
      total: 3,
      archetypes: [
        { name: 'Kraum + Tymna', decks: 2, imageUrl: null },
        { name: 'Cat Collector', decks: 1, imageUrl: 'https://img/cc.jpg' },
      ],
    })
    expect((await meta.$get({ query: { format: 'Nothing' } })).status).toBe(404)
    const { decks } = await ok(await meta.decks.$get({ query: { archetype: 'mtg:EDH:Kraum + Tymna' } }))
    expect(decks).toEqual([
      { id: 'mtg:EDH:new:ann', name: 'Kraum + Tymna', player: 'Ann', tournament: 'New', placement: 'Winner', players: 20, played: '20 December' },
      { id: 'mtg:EDH:old:di', name: 'Kraum + Tymna', player: 'Di', tournament: 'Old', placement: 'Winner', players: 16, played: '19 December' },
    ])
    const winners = await ok(await meta.results.$get({ query: { format: 'EDH', top: '1' } }))
    expect(winners.decks.map((d) => [d.archetype, d.player])).toEqual([['mtg:EDH:Kraum + Tymna', 'Ann'], ['mtg:EDH:Kraum + Tymna', 'Di']])
    expect(winners.archetypes).toEqual([{ name: 'Kraum + Tymna', decks: 2, imageUrl: null }])
    expect((await meta.results.$get({ query: { format: 'Nothing' } })).status).toBe(404)
    expect((await meta.decks.$get({ query: { archetype: 'mtg:EDH:Nothing' } })).status).toBe(404)
    expect((await meta.decks.$get({ query: { archetype: 'mtg:Nothing:x' } })).status).toBe(404)
    expect(count('topdeck.gg/api/v2/tournaments')).toBe(1)

    const deck = async (id: string) => client.v1.me.decks[':id'].$get({ param: { id } }, as)
    const opened = await ok(await deck('mtg:EDH:new:ann'))
    expect(opened.url).toBe('https://topdeck.gg/bracket/new')
    expect(opened.cards.map((c) => [c.section, c.name, c.cardType, c.quantity])).toEqual([
      ['commander', 'Cat Collector', 'Legendary Creature', 1],
      ['main', 'Sol Ring', 'Artifact', 1],
      ['main', 'Unheard Of', '', 2],
    ])
    const text = await ok(await deck('mtg:EDH:new:bo'))
    expect(text.cards.map((c) => [c.section, c.name, c.quantity])).toEqual([
      ['commander', 'Cat Collector', 1], ['main', 'Sol Ring', 1], ['main', 'Plains', 7],
    ])
    expect((await deck('mtg:EDH:old:di')).status).toBe(404) // only a link
    expect((await deck('mtg:EDH:new:someone')).status).toBe(404)

    await sync(as, { since: 0, changes: [{ kind: 'collection', key: 'mtg:fdn:sr', data: entry(1) }] })
    const id = await makeList(as, { game: 'MTG', deck: { id: 'mtg:EDH:new:ann', missingOnly: true } })
    const { entries } = await ok(await open(id, as))
    expect(entries.map((e) => [e.cardName, e.quantity])).toEqual([['Cat Collector', 1], ['Unheard Of', 2]])
  } finally {
    for (const key of Object.keys(added)) delete upstream[key]
    upstream['cards/collection'] = collection
    vi.unstubAllEnvs()
  }
})

test('a list can be made from a tournament deck: from all of it, or from what is missing', async () => {
  const as = await signIn()
  const deck = client.v1.me.decks[':id']
  // Only decks from the tournaments are looked up.
  expect((await deck.$get({ param: { id: 'blue-eyes-turbo-7' } }, as)).status).toBe(404)
  await ok(await meta.decks.$get({ query: { archetype: 'Blue-Eyes' } }))

  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } }))
  await ok(await client.v1.catalog.printings.$get({ query: { game: 'YUGIOH', name: 'Destiny Draw' } }))
  const printings = await ok(await client.v1.me.printings.$get({ query: { game: 'YUGIOH', name: 'Destiny Draw' } }, as))
  const changes = [BLUE_EYES, ...printings.printings.map((p) => p.card.id)].map((key) => ({ kind: 'collection' as const, key, data: entry(1) }))
  expect(changes.length).toBeGreaterThan(2) // two versions of Destiny Draw
  await sync(as, { since: 0, changes: changes.slice(0, 3) })

  const opened = await ok(await deck.$get({ param: { id: 'blue-eyes-turbo-7' } }, as))
  expect(opened.url).toBe('https://ygoprodeck.com/deck/blue-eyes-turbo-7')
  expect(opened.cards.map((c) => [c.section, c.name, c.quantity, c.owned])).toEqual([
    ['main', 'Blue-Eyes White Dragon', 3, 1], // one of them with other artwork
    ['main', 'Destiny Draw', 1, 1],
    ['extra', 'Fusion', 1, 0],
    ['side', 'Destiny Draw', 2, 1],
  ])

  const from = async (missingOnly: boolean) => {
    const id = await makeList(as, { game: 'YUGIOH', deck: { id: 'blue-eyes-turbo-7', missingOnly } })
    const { entries } = await ok(await open(id, as))
    expect(entries.every((e) => e.cardId === null && !e.foil)).toBe(true)
    expect(entries.find((e) => e.cardName === 'Fusion')!.imageUrl).toBe('https://img/f.jpg')
    return entries.map((e) => [e.cardName, e.quantity])
  }
  expect(await from(false)).toEqual([['Blue-Eyes White Dragon', 3], ['Destiny Draw', 3], ['Fusion', 1]])
  expect(await from(true)).toEqual([['Blue-Eyes White Dragon', 2], ['Destiny Draw', 1], ['Fusion', 1]])
  expect(count('ygoprodeck.com/deck/')).toBe(1)

  // A list of missing cards keeps up with the collection.
  const id = await makeList(as, { game: 'YUGIOH', deck: { id: 'blue-eyes-turbo-7', missingOnly: true } })
  const shown = async () => (await ok(await open(id, as))).entries.map((e) => [e.cardName, e.quantity])
  const onOverview = async () => {
    const { own } = await ok(await client.v1.me.lists.$get({ query: { game: 'YUGIOH' } }, as))
    return own.find((l) => l.id === id)!.cards
  }
  const own = (delta: number) => client.v1.me.collection.$post({ json: { cardId: BLUE_EYES, delta } }, as)
  expect(await onOverview()).toBe(4)
  await own(1)
  expect(await shown()).toEqual([['Blue-Eyes White Dragon', 1], ['Destiny Draw', 1], ['Fusion', 1]])
  await own(1)
  expect(await shown()).toEqual([['Destiny Draw', 1], ['Fusion', 1]])
  expect(await onOverview()).toBe(2)
  await addCard(as, id, null, 'Blue-Eyes White Dragon') // one more than the user has
  expect(await shown()).toContainEqual(['Blue-Eyes White Dragon', 1])
  await addCard(as, id, null, 'Blue-Eyes White Dragon', -1)
  await own(-2)
  expect(await shown()).toContainEqual(['Blue-Eyes White Dragon', 2])

  const json = { id: randomUUID(), name: 'X', game: 'YUGIOH' as const, type: 'WANT' as const, public: false, people: [], deck: { id: 'unknown-1', missingOnly: false } }
  expect((await client.v1.me.lists.$post({ json }, as)).status).toBe(404)
})

test('what someone paid for their cards gives their profit', async () => {
  const [yugi, joey] = [await signIn(), await signIn('joey')]
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await refreshMagicPrices()
  const [cat, dog] = ['mtg:fdn:11111111-1111-1111-1111-111111111111', 'mtg:fdn:dog']
  await db.execute(sql`insert into cards values
    (${cat}, 'mtg:fdn', 'MTG', 'Cat Collector', '004', 'Uncommon', '', '', '', null),
    (${dog}, 'mtg:fdn', 'MTG', 'Dog', '008', 'Rare', '', '', '', null)`)
  const own = async (cardId: string, delta: number) => ok(await client.v1.me.collection.$post({ json: { cardId, delta } }, yugi))
  const buy = (id: string, copies: number, price: number) =>
    client.v1.me.cards[':id'].purchases.$post({ param: { id }, json: { copies, price } }, yugi)
  const bought = async (as = yugi) => ok(await client.v1.me.cards[':id'].purchases.$get({ param: { id: cat } }, as))
  const profit = async () => (await ok(await client.v1.me.portfolio.$get({ query: { game: 'MTG' } }, yugi))).profit

  await own(cat, 4)
  await own(dog, 1)
  expect(await bought()).toEqual({ purchases: [], profit: null })
  expect(await profit()).toBeNull()

  await ok(await buy(cat, 2, 0.1))
  await ok(await buy(cat, 1, 0.4))
  await ok(await buy(dog, 1, 5)) // without a price today, so it is left out
  expect(await bought()).toMatchObject({
    purchases: [{ copies: 2, price: 0.1 }, { copies: 1, price: 0.4 }],
    profit: { copies: 3, paid: 0.6, worth: 0.75, change: 0.15 },
  })
  expect(await profit()).toMatchObject({ copies: 3, paid: 0.6, worth: 0.75, change: 0.15, cards: [{ card: { id: cat, quantity: 4 }, change: 0.15 }] })

  // Sold two: the one that is left counts at the average.
  await own(cat, -3)
  const { purchases, profit: left } = await bought()
  expect(left).toEqual({ copies: 1, paid: 0.2, worth: 0.25, change: 0.05 })

  // Nobody else sees or removes it.
  expect((await bought(joey)).purchases).toEqual([])
  const remove = (as: As) => client.v1.me.purchases[':id'].$delete({ param: { id: String(purchases[0]!.id) } }, as)
  await ok(await remove(joey))
  expect((await bought()).purchases).toHaveLength(2)
  await ok(await remove(yugi))
  expect((await bought()).purchases).toMatchObject([{ copies: 1, price: 0.4 }])

  expect((await buy(cat, 0, 1)).status).toBe(400)
  expect((await buy(cat, 1, -1)).status).toBe(400)
  expect((await buy('mtg:none:1', 1, 1)).status).toBe(404)
})

test('card pictures are fetched once and then come from our own copy', async () => {
  expect(ownPicture('https://images.ygoprodeck.com/images/cards_small/7.jpg')).toBe('https://banishd-api.vercel.app/v1/pictures/7.jpg')
  expect(ownPicture('https://images.ygoprodeck.com/images/cards/7.jpg')).toBe('https://banishd-api.vercel.app/v1/pictures/large/7.jpg')
  expect(ownPicture('https://img/be.jpg')).toBe('https://img/be.jpg')

  const jpeg = () => new Response('a picture', { headers: { 'Content-Type': 'image/jpeg' } })
  fetchMock.mockImplementationOnce(async () => jpeg())
  for (let i = 0; i < 2; i++) {
    const res = await app.request('/v1/pictures/7.jpg')
    expect([res.status, res.headers.get('content-type'), await res.text()]).toEqual([200, 'image/jpeg', 'a picture'])
    expect(res.headers.get('cache-control')).toContain('immutable')
  }
  expect(fetchMock.mock.calls.map(String)).toEqual([expect.stringContaining('images/cards_small/7.jpg')])

  fetchMock.mockImplementationOnce(async () => jpeg())
  expect((await app.request('/v1/pictures/large/7.jpg')).status).toBe(200)
  expect((await app.request('/v1/pictures/8.jpg')).status).toBe(404)
  expect((await app.request('/v1/pictures/99999999999.jpg')).status).toBe(404)
  // Something else than a picture is a failure for now, and must not be kept.
  fetchMock.mockImplementationOnce(async () => new Response('<html>'))
  const failed = await app.request('/v1/pictures/9.jpg')
  expect([failed.status, failed.headers.get('cache-control')]).toEqual([500, null])
  expect((await db.select({ id: pictures.id }).from(pictures))).toEqual([{ id: 7 }])
})

type Synced = { quantity: number; foilQuantity: number }
/** Copies and foil copies of everything in the collection. */
const collectionOf = async (as: As) =>
  Object.fromEntries((await sync(as, { since: 0, changes: [] })).items.filter((i) => i.kind === 'collection').map((i) => [i.key, [(i.data as Synced).quantity, (i.data as Synced).foilQuantity]]))

test('copies added on two devices at once add up', async () => {
  const yugi = await signIn()
  const key = 'mtg:fdn:cat'
  const base = entry(3)
  const { rev } = await sync(yugi, { since: 0, changes: [{ kind: 'collection', key, data: base, base: null }] })

  // One more on the website while the phone is offline, and one more on the phone.
  await ok(await client.v1.me.collection.$post({ json: { cardId: key, delta: 1 } }, yugi))
  const upload: Sync = { since: rev, batch: randomUUID(), changes: [{ kind: 'collection', key, data: { ...entry(4), updatedAt: 2 }, base }] }
  const answer = await sync(yugi, upload)
  expect(answer.items).toMatchObject([{ kind: 'collection', key, data: { quantity: 5 } }])
  // The answer got lost, so the phone sends the same once more.
  expect((await sync(yugi, upload)).items).toMatchObject([{ key, data: { quantity: 5 } }])
  expect(await collectionOf(yugi)).toEqual({ [key]: [5, 0] })

  // Nothing to tell when nobody else changed it.
  const after = await sync(yugi, { since: answer.rev, batch: randomUUID(), changes: [{ kind: 'collection', key, data: { ...entry(7), updatedAt: Date.now() + 1000 }, base: entry(5) }] })
  expect(after.items).toEqual([])
  // Taking away all three that the phone knew of leaves those it did not.
  await sync(yugi, { since: after.rev, changes: [{ kind: 'collection', key, data: null, base: entry(3) }] })
  expect(await collectionOf(yugi)).toEqual({ [key]: [4, 0] })
  // Old versions of the app still overwrite.
  await sync(yugi, { since: 0, changes: [{ kind: 'collection', key, data: { ...entry(1), foilQuantity: 3 } }] })
  expect(await collectionOf(yugi)).toEqual({ [key]: [1, 1] })
})

test('decks and cards on lists add up too', async () => {
  const yugi = await signIn()
  const listId = await makeList(yugi)
  const card = { listId, entryKey: 'cat', foil: false, cardId: 'mtg:fdn:cat', cardName: 'Cat', updatedAt: 1 }
  const key = `${listId}|false|cat`
  await sync(yugi, { since: 0, changes: [{ kind: 'list_card', key, data: { ...card, quantity: 2 } }, { kind: 'precon_owned', key: 'p', data: { count: 1 } }] })
  await sync(yugi, {
    since: 0,
    changes: [
      { kind: 'list_card', key, data: { ...card, quantity: 3 }, base: { ...card, quantity: 1 } },
      { kind: 'precon_owned', key: 'p', data: { count: 1 }, base: null },
    ],
  })
  const items = async () => (await sync(yugi, { since: 0, changes: [] })).items
  expect(await items()).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'list_card', data: { ...card, quantity: 4 } }),
    expect.objectContaining({ kind: 'precon_owned', data: { count: 2 } }),
  ]))
  await sync(yugi, { since: 0, changes: [{ kind: 'list_card', key, data: null, base: { ...card, quantity: 1 } }] })
  expect((await items()).map((i) => i.kind).sort()).toEqual(['card_list', 'precon_owned'])
})

test('foil copies are counted, priced, exported and imported apart from the others', async () => {
  const yugi = await signIn()
  await refreshMagicPrices()
  const cat = 'mtg:fdn:11111111-1111-1111-1111-111111111111'
  await db.execute(sql`insert into cards (id, set_id, game, name, collector_number, rarity, card_type, mana_or_stats, description)
    values (${cat}, 'mtg:fdn', 'MTG', 'Cat Collector', '7', 'Common', 'Creature', '', '')`)
  const add = async (delta: number, foil?: boolean) => ok(await client.v1.me.collection.$post({ json: { cardId: cat, delta, foil } }, yugi))
  const owned = async () => (await collectionOf(yugi))[cat]
  await add(2)
  await add(1, true)
  expect(await owned()).toEqual([3, 1])
  // 2 × 0.25 and 1 × 2.
  const value = async (top?: string) => ok(await client.v1.me.portfolio.$get({ query: { game: 'MTG', top } }, yugi))
  expect(await value()).toMatchObject({ value: 2.5, copies: 3, unpriced: 0, different: 1, top: [{ worth: 2.5, card: { quantity: 3, foilQuantity: 1 } }] })
  expect((await value('0')).top).toEqual([])
  expect((await db.select().from(portfolioDays))[0]!.cards).toEqual({ [cat]: [2, 0.25], [`foil ${cat}`]: [1, 2] })

  const collection = async () => (await ok(await client.v1.me.collection.$get({ query: { game: 'MTG' } }, yugi))).cards[0]!
  expect(await collection()).toMatchObject({ quantity: 3, foilQuantity: 1, price: { amount: 0.25 } })
  // Those that are not foil go first; the foil button takes nothing else.
  await add(-2)
  expect(await owned()).toEqual([1, 1])
  expect(await collection()).toMatchObject({ price: { amount: 2 } })
  await add(1)
  await add(-5, true)
  expect(await owned()).toEqual([1, 0])
  await add(2, true)

  const csv = await (await client.v1.me.export.$get({ query: { game: 'MTG' } }, yugi)).text()
  expect(csv.split('\r\n').slice(1, 3).map((line) => [line[0], line.includes(',foil,')])).toEqual([['1', false], ['2', true]])
  const found = await ok(await client.v1.catalog.import.$post({ json: { game: 'MTG', text: csv } }))
  expect(found.cards).toMatchObject([{ card: { id: cat }, quantity: 3, foilQuantity: 2 }])
})

test('an import can be undone, without what happened since', async () => {
  const yugi = await signIn()
  const last = async () => (await ok(await client.v1.me.import.$get({}, yugi))).last
  await ok(await client.v1.me.collection.$post({ json: { cardId: 'a', delta: 4 } }, yugi))
  expect(await last()).toBeNull()
  const cards = [{ id: 'a', quantity: 1, foilQuantity: 1 }, { id: 'b', quantity: 2 }]
  await ok(await client.v1.me.import.$post({ json: { cards, replace: true } }, yugi))
  expect(await collectionOf(yugi)).toEqual({ a: [1, 1], b: [2, 0] })
  expect(await last()).toMatchObject({ cards: 2 })
  await ok(await client.v1.me.collection.$post({ json: { cardId: 'b', delta: 1 } }, yugi))
  await ok(await client.v1.me.import.undo.$post({}, yugi))
  expect(await collectionOf(yugi)).toEqual({ a: [4, 0], b: [1, 0] })
  expect(await last()).toBeNull()
  expect((await client.v1.me.import.undo.$post({}, yugi)).status).toBe(404)
})

test('a deck someone typed in can be changed and deleted', async () => {
  const yugi = await signIn()
  const deck = { game: 'MTG' as const, name: 'Mine', category: '', releaseYear: 2026, decklist: '2 Cat\n1 Dog\n1 Bird' }
  const { id } = await ok(await client.v1.me.precons.$post({ json: { ...deck, addToCollection: true } }, yugi))
  const setId = id.replace('precon:custom:', 'custom:mtg:')
  await ok(await client.v1.me.collection.$post({ json: { cardId: `${setId}:2`, delta: 3 } }, yugi))
  await ok(await client.v1.me.favorites.$post({ json: { type: 'card', id: `${setId}:3`, favorite: true } }, yugi))
  const listId = await makeList(yugi)
  await addCard(yugi, listId, `${setId}:3`, 'Bird')

  const change = (of: string, as = yugi) => client.v1.me.precons[':id'].$put({ param: { id: of }, json: { ...deck, name: 'Better', decklist: '1 Bird\n3 Dog\n1 Fish' } }, as)
  expect((await change(id, await signIn('kaiba'))).status).toBe(404)
  const { id: next } = await ok(await change(id))
  const nextSet = next.replace('precon:custom:', 'custom:mtg:')
  // Two more dogs in the deck on top of the four there were, and the cats are gone.
  expect(await collectionOf(yugi)).toEqual({ [`${nextSet}:1`]: [1, 0], [`${nextSet}:2`]: [6, 0], [`${nextSet}:3`]: [1, 0] })
  const { items } = await sync(yugi, { since: 0, changes: [] })
  expect(items.filter((i) => i.kind !== 'collection').map((i) => [i.kind, i.key]).sort()).toEqual([
    ['card_list', listId], ['custom_precon', next], ['fav_card', `${nextSet}:1`], ['list_card', `${listId}|false|${nextSet}:1`], ['precon_owned', next],
  ])

  await ok(await client.v1.me.precons[':id'].$delete({ param: { id: next } }, yugi))
  expect((await sync(yugi, { since: 0, changes: [] })).items.map((i) => i.kind)).toEqual(['card_list'])
  expect((await client.v1.me.precons[':id'].$delete({ param: { id: next } }, yugi)).status).toBe(404)
})

test('whoever is blocked can neither write nor ask nor find, and is not told', async () => {
  const [yugi, kaiba] = [await signIn(), await signIn('kaiba')]
  const add = (as: As, name: string) => client.v1.me.friends[':name'].$put({ param: { name } }, as)
  const friends = async (as: As) => ok(await client.v1.me.friends.$get({}, as))
  const write = (as: As, name: string) => client.v1.me.friends[':name'].messages.$post({ param: { name }, json: { text: 'You are a third-rate duelist.' } }, as)
  await add(yugi, 'kaiba')
  await add(kaiba, 'yugi')
  await write(kaiba, 'yugi')
  const listId = await makeList(yugi, { people: ['kaiba'] })

  await ok(await client.v1.me.reports.$post({ json: { name: 'kaiba', reason: 'Insults' } }, yugi))
  expect((await db.execute(sql`select reason, messages->0->>'text' as text from reports`)).rows).toEqual([{ reason: 'Insults', text: 'You are a third-rate duelist.' }])
  expect((await ok(await client.v1.status.$get())).openReports).toBe(1)

  await ok(await client.v1.me.blocked[':name'].$put({ param: { name: 'kaiba' } }, yugi))
  expect(await friends(yugi)).toMatchObject({ friends: [], received: [], blocked: ['kaiba'], chats: [] })
  expect((await write(kaiba, 'yugi')).status).toBe(404)
  expect((await open(listId, kaiba)).status).toBe(403)
  const people = async (as: As, q: string) => (await ok(await client.v1.me.people.$get({ query: { q } }, as))).people
  expect(await people(kaiba, 'yugi')).toEqual([])
  expect(await people(yugi, 'kaiba')).toEqual([])
  push.sent.length = 0
  expect(await ok(await add(kaiba, 'yugi'))).toMatchObject({ state: 'sent' })
  expect(await friends(kaiba)).toMatchObject({ sent: ['yugi'], blocked: [] })
  expect((await friends(yugi)).received).toEqual([])
  expect((await add(yugi, 'kaiba')).status).toBe(400)

  await ok(await client.v1.me.blocked[':name'].$delete({ param: { name: 'kaiba' } }, yugi))
  expect(await ok(await add(yugi, 'kaiba'))).toMatchObject({ state: 'friends' })
})

test('nobody can ask for more than their share', async () => {
  const importAs = (headers: Record<string, string>) => client.v1.catalog.import.$post({ json: { game: 'MTG', text: '' } }, { headers })
  const many = async (headers: Record<string, string>) => {
    const answers = []
    for (let i = 0; i < 21; i++) answers.push((await importAs(headers)).status)
    return answers.slice(-2)
  }
  vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] }) // all in one minute
  try {
    expect(await many({ 'x-real-ip': '1.2.3.4' })).toEqual([200, 429])
    expect((await importAs({ 'x-real-ip': '1.2.3.5' })).status).toBe(200)
    // One connection has many IPv6 addresses.
    expect(await many({ 'x-real-ip': '2001:db8::1' })).toEqual([200, 429])
    expect((await importAs({ 'x-real-ip': '2001:db8:0:0:9:9:9:9' })).status).toBe(429)
    expect((await importAs({ 'x-real-ip': '2001:db8:0:1::1' })).status).toBe(200)
    // Someone signed in counts by account, wherever they are.
    const { headers } = await signIn()
    expect((await importAs({ ...headers, 'x-real-ip': '1.2.3.4' })).status).toBe(200)
    vi.setSystemTime(Date.now() + 60_000)
    expect((await importAs({ 'x-real-ip': '1.2.3.4' })).status).toBe(200)
  } finally {
    vi.useRealTimers()
  }
})

const usual = { foil: false, condition: 'NM', language: 'EN', binderId: null } as const
const copiesOf = async (as: As, id = CAT) => (await ok(await client.v1.me.cards[':id'].copies.$get({ param: { id } }, as))).copies
type NewCopies = Parameters<(typeof client.v1.me.cards)[':id']['copies']['$post']>[0]['json']
const addCopies = (as: As, json: NewCopies, id = CAT) => client.v1.me.cards[':id'].copies.$post({ param: { id }, json }, as)
async function makeBinder(as: As, name = 'Trades') {
  const id = randomUUID()
  await ok(await client.v1.me.binders.$post({ json: { id, name, kind: 'BINDER' } }, as))
  return id
}

test('copies have a condition, a language and a binder, and are near mint and English unless said otherwise', async () => {
  const [yugi, joey] = [await signIn(), await signIn('joey')]
  await catWithPrice()
  await ok(await client.v1.me.collection.$post({ json: { cardId: CAT, delta: 3 } }, yugi))
  expect(await copiesOf(yugi)).toEqual([{ ...usual, quantity: 3 }])
  const played = { foil: false, condition: 'LP', language: 'DE', binderId: null } as const
  await ok(await addCopies(yugi, { ...played, delta: 2 }))
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [5, 0] })
  expect(await copiesOf(yugi)).toEqual([{ ...usual, quantity: 3 }, { ...played, quantity: 2 }])

  const binderId = await makeBinder(yugi)
  const move = (as: As, to: string) =>
    client.v1.me.cards[':id'].copies.move.$post({ param: { id: CAT }, json: { from: played, to: { ...played, binderId: to }, quantity: 1 } }, as)
  await ok(await move(yugi, binderId))
  expect((await move(yugi, await makeBinder(joey))).status).toBe(404)
  expect(await copiesOf(yugi)).toEqual([{ ...usual, quantity: 3 }, { ...played, quantity: 1 }, { ...played, binderId, quantity: 1 }])
  expect((await ok(await client.v1.me.binders.$get({ query: { game: 'MTG' } }, yugi))).binders).toMatchObject([{ id: binderId, copies: 1, worth: 0.25 }])
  expect(await copiesOf(joey)).toEqual([])

  // A phone that knows nothing of all this takes copies away: the usual ones first.
  await sync(yugi, { since: 0, changes: [{ kind: 'collection', key: CAT, data: entry(4) }] })
  expect((await copiesOf(yugi)).map((g) => g.quantity)).toEqual([2, 1, 1])
  await ok(await client.v1.me.collection.$post({ json: { cardId: CAT, delta: -3 } }, yugi))
  expect(await copiesOf(yugi)).toEqual([{ ...played, quantity: 1 }])

  // The cards of a deleted binder stay.
  await ok(await addCopies(yugi, { ...usual, binderId, delta: 2 }))
  await client.v1.me.binders[':id'].$delete({ param: { id: binderId } }, joey)
  expect(await copiesOf(yugi)).toHaveLength(2)
  await ok(await client.v1.me.binders[':id'].$delete({ param: { id: binderId } }, yugi))
  expect(await copiesOf(yugi)).toEqual([{ ...usual, quantity: 2 }, { ...played, quantity: 1 }])
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [3, 0] })
})

test('many cards are changed at once, and changed back', async () => {
  const yugi = await signIn()
  await catWithPrice()
  const dog = 'mtg:fdn:dog'
  await sync(yugi, { since: 0, changes: [{ kind: 'collection', key: CAT, data: { ...entry(3), foilQuantity: 1 } }, { kind: 'collection', key: dog, data: entry(1) }] })
  type Action = Parameters<typeof client.v1.me.collection.bulk.$post>[0]['json']['action']
  const edit = async (action: Action) => ok(await client.v1.me.collection.bulk.$post({ json: { cardIds: [CAT, dog, 'mtg:fdn:unowned'], action } }, yugi))
  const undo = () => client.v1.me.collection.bulk.undo.$post({}, yugi)

  await edit({ type: 'remove' })
  expect(await collectionOf(yugi)).toEqual({})
  await ok(await undo())
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [3, 1], [dog]: [1, 0] })
  expect((await undo()).status).toBe(404)

  await edit({ type: 'condition', condition: 'PL' })
  expect(await copiesOf(yugi)).toEqual([{ ...usual, condition: 'PL', quantity: 2 }, { ...usual, foil: true, condition: 'PL', quantity: 1 }])
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [3, 1], [dog]: [1, 0] })
  await ok(await client.v1.me.collection.$post({ json: { cardId: dog, delta: -1 } }, yugi)) // gone since
  await ok(await undo())
  expect(await copiesOf(yugi)).toEqual([{ ...usual, quantity: 2 }, { ...usual, foil: true, quantity: 1 }])
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [3, 1] })
  await edit({ type: 'add', copies: 2 })
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [5, 1] })
})

test('conditions and languages survive an export and an import, and its undoing', async () => {
  const yugi = await signIn()
  await catWithPrice()
  await ok(await client.v1.me.collection.$post({ json: { cardId: CAT, delta: 1 } }, yugi))
  await ok(await addCopies(yugi, { foil: true, condition: 'GD', language: 'JA', delta: 2 }))
  const before = await copiesOf(yugi)
  const text = await (await client.v1.me.export.$get({ query: { game: 'MTG' } }, yugi)).text()
  expect(text).toContain('foil,Good,Japanese')
  const read = await ok(await client.v1.catalog.import.$post({ json: { game: 'MTG', text } }))
  const cards = read.cards.map(({ card, quantity, foilQuantity, kinds }) => ({ id: card.id, quantity, foilQuantity, kinds }))
  await ok(await client.v1.me.import.$post({ json: { cards, replace: false } }, yugi))
  expect((await copiesOf(yugi)).map((g) => [g.condition, g.quantity])).toEqual([['NM', 2], ['GD', 4]])
  await ok(await client.v1.me.import.undo.$post({}, yugi))
  expect(await copiesOf(yugi)).toEqual(before)
  await ok(await client.v1.me.import.$post({ json: { cards: [{ id: CAT, quantity: 4 }], replace: true } }, yugi))
  expect((await copiesOf(yugi)).map((g) => [g.condition, g.quantity])).toEqual([['NM', 2], ['GD', 2]])
})

test('Android says after an import which of the copies it counted are special', async () => {
  const yugi = await signIn()
  await catWithPrice()
  await sync(yugi, { since: 0, changes: [{ kind: 'collection', key: CAT, data: entry(3) }] })
  const kinds = [{ foil: false, condition: 'EX' as const, language: 'DE' as const, quantity: 2 }, { foil: true, condition: 'PL' as const, language: 'EN' as const, quantity: 1 }]
  const describe = () => client.v1.me.copies.$post({ json: { cards: [{ id: CAT, kinds }] } }, yugi)
  await ok(await describe())
  // There is no foil copy that could be played.
  expect(await copiesOf(yugi)).toEqual([{ ...usual, quantity: 1 }, { ...usual, condition: 'EX', language: 'DE', quantity: 2 }])
  await ok(await describe())
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [3, 0] })
})

test('the missing cards of a set go on a want list, once', async () => {
  const yugi = await signIn()
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  await ok(await client.v1.me.collection.$post({ json: { cardId: 'mtg:fdn:cat', delta: 1 } }, yugi))
  const listId = randomUUID()
  const add = (id: string = listId) => client.v1.me.sets[':id'].missing.$post({ param: { id: 'mtg:fdn' }, json: { listId: id, unique: false } }, yugi)
  expect(await ok(await add())).toEqual({ added: 1 })
  expect(await ok(await add())).toEqual({ added: 0 })
  const { list, entries } = await ok(await open(listId, yugi))
  expect(list).toMatchObject({ name: 'Missing from Foundations', type: 'WANT', public: false })
  expect(entries).toMatchObject([{ cardId: 'mtg:fdn:dog', quantity: 1 }])
  expect((await add(await makeList(yugi, { type: 'TRADE' }))).status).toBe(400)
})

const built = client.v1.me['built-decks']
async function makeDeck(as: As, json: Partial<Parameters<typeof built.$post>[0]['json']> = {}) {
  const id = json.id ?? randomUUID()
  const { unknown } = await ok(await built.$post({ json: { id, game: 'YUGIOH', name: 'Heroes', format: 'TCG', public: false, ...json } }, as))
  return { id, unknown }
}

test('decks are built, checked against the rules and compared with the collection', async () => {
  const [yugi, joey] = [await signIn(), await signIn('joey')]
  await ok(await client.v1.catalog.sets.$get({ query: {} }))
  const get = async (id: string, as = yugi) => ok(await built[':id'].$get({ param: { id } }, as))
  const { id } = await makeDeck(yugi)
  const change = (name: string, delta: number, section: 'main' | 'side' | null = null, as = yugi) =>
    built[':id'].cards.$post({ param: { id }, json: { section, name, delta } }, as)
  await ok(await change('Destiny Draw', 2))
  await ok(await change('Destiny Draw', 1, 'side'))
  await ok(await change('Destiny HERO - Unprinted', 1).then(async (r) => (r.ok ? r : change('Destiny Draw', 0))))
  expect((await change('Nobody', 1)).status).toBe(404)
  expect((await change('Destiny Draw', 1, null, joey)).status).toBe(404)
  const deck = await get(id)
  expect(deck.cards.filter((c) => c.name === 'Destiny Draw')).toMatchObject([
    { section: 'main', cardType: 'Spell Card', quantity: 2, owned: 0 },
    { section: 'side', quantity: 1 },
  ])
  expect(deck.problems).toEqual(expect.arrayContaining([
    { text: expect.stringContaining('at least 40'), cards: [] },
    { text: 'Limited to one copy', cards: ['Destiny Draw'] },
  ]))
  await ok(await client.v1.me.collection.$post({ json: { cardId: 'ygo:SDBE:45809008', delta: 2 } }, yugi))
  expect((await get(id)).cards.find((c) => c.section === 'main' && c.name === 'Destiny Draw')).toMatchObject({ owned: 2 })
  await ok(await change('Destiny Draw', -1, 'side'))
  expect((await get(id)).cards.some((c) => c.section === 'side')).toBe(false)

  // Private until its owner makes it public.
  expect((await built[':id'].$get({ param: { id } }, joey)).status).toBe(404)
  expect((await client.v1.people.decks[':id'].$get({ param: { id } })).status).toBe(404)
  await ok(await built[':id'].$patch({ param: { id }, json: { public: true } }, yugi))
  expect((await ok(await built.$get({ query: { game: 'YUGIOH' } }, joey))).community).toMatchObject([{ id, owner: 'yugi', owned: 0 }])
  expect(await ok(await client.v1.people.decks[':id'].$get({ param: { id } }))).toMatchObject({ mine: false, signedIn: false })
  expect((await built[':id'].$patch({ param: { id }, json: { name: 'Mine' } }, joey)).status).toBe(404)
  const copy = await makeDeck(joey, { copyOf: id, name: 'Copy' })
  expect((await get(copy.id, joey)).cards).toHaveLength((await get(id)).cards.length)

  // What is missing goes on a list, as for tournament decks.
  const listId = await makeList(joey, { game: 'YUGIOH', deck: { id, missingOnly: true } })
  expect((await ok(await open(listId, joey))).entries).toMatchObject([{ cardName: 'Destiny Draw', quantity: 2 }])
  await built[':id'].$delete({ param: { id } }, joey)
  expect((await ok(await built.$get({ query: { game: 'YUGIOH' } }, yugi))).own).toHaveLength(1)
  await ok(await built[':id'].$delete({ param: { id } }, yugi))
  expect((await ok(await built.$get({ query: { game: 'YUGIOH' } }, yugi))).own).toEqual([])
})

test('a pasted decklist knows its sections, and Magic has rules of its own', async () => {
  const yugi = await signIn()
  await catWithPrice()
  const { id, unknown } = await makeDeck(yugi, {
    game: 'MTG', format: 'modern', name: 'Cats', text: 'Deck\n5 Cat Collector (FDN) 4\n\nSideboard:\n1x Cat Collector\n2 No Such Card',
  })
  expect(unknown).toEqual(['No Such Card'])
  const deck = await ok(await built[':id'].$get({ param: { id } }, yugi))
  expect(deck.cards).toMatchObject([{ section: 'main', quantity: 5 }, { section: 'side', quantity: 1 }])
  expect(deck.problems?.map((p) => p.text)).toEqual(['The main deck needs at least 60 cards and has 5.', 'Banned in Modern', 'No more than four copies of a card'])
  await ok(await built[':id'].$patch({ param: { id }, json: { format: 'CASUAL' } }, yugi))
  expect((await ok(await built[':id'].$get({ param: { id } }, yugi))).problems).toEqual([])
  expect((await built[':id'].$patch({ param: { id }, json: { format: 'TCG' } }, yugi)).status).toBe(400)
})

test('a trade changes the collection and tells later how it turned out', async () => {
  const yugi = await signIn()
  await catWithPrice()
  const dog = 'mtg:fdn:22222222-2222-2222-2222-222222222222'
  await db.execute(sql`insert into cards values (${dog}, 'mtg:fdn', 'MTG', 'Cat Collector', '005', 'Rare', '', '', '', null)`)
  await setCatPrice(10)
  await ok(await client.v1.me.collection.$post({ json: { cardId: CAT, delta: 3 } }, yugi))
  await ok(await client.v1.me.cards[':id'].purchases.$post({ param: { id: CAT }, json: { copies: 2, price: 4 } }, yugi))
  type Trade = Parameters<typeof client.v1.me.trades.$post>[0]['json']
  const record = (json: Partial<Trade>) =>
    client.v1.me.trades.$post({ json: { game: 'MTG', day: daysAgo(0), given: [], received: [], ...json } }, yugi)
  const list = async () => ok(await client.v1.me.trades.$get({ query: { game: 'MTG' } }, yugi))

  // Sold for two euros more than it is worth, and for eight more than it cost.
  const { id } = await ok(await record({ partner: 'Joey', given: [{ cardId: CAT, quantity: 1 }], moneyIn: 12 }))
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [2, 0] })
  expect((await list()).trades).toMatchObject([{ partner: 'Joey', then: { gave: 10, got: 0, result: 2 }, now: { result: 2 }, realised: 8 }])
  await setCatPrice(15) // it would have been worth more by now
  expect(await list()).toMatchObject({ trades: [{ then: { result: 2 }, now: { gave: 15, result: -3 }, realised: 8 }], totals: { then: 2, now: -3, realised: 8 } })
  expect((await ok(await client.v1.me.portfolio.$get({ query: { game: 'MTG' } }, yugi))).realised).toBe(8)
  expect((await ok(await client.v1.me.cards[':id'].purchases.$get({ param: { id: CAT } }, yugi))).purchases).toMatchObject([{ copies: 1, price: 4 }])

  expect((await record({ given: [{ cardId: CAT, quantity: 9 }] })).status).toBe(400)
  expect((await record({ moneyIn: 5 })).status).toBe(400)
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [2, 0] })

  // Undone, the card and what it cost are back.
  await ok(await client.v1.me.trades[':id'].$delete({ param: { id: String(id) }, query: { undo: 'true' } }, yugi))
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [3, 0] })
  expect((await ok(await client.v1.me.cards[':id'].purchases.$get({ param: { id: CAT } }, yugi))).purchases).toMatchObject([{ copies: 1, price: 4 }, { copies: 1, price: 4 }])

  // What comes in counts as bought, and stays so when only the record is deleted.
  const swap = await ok(await record({ given: [{ cardId: CAT, quantity: 2 }], received: [{ cardId: dog, quantity: 1, condition: 'EX' }], moneyOut: 1 }))
  expect((await copiesOf(yugi, dog))).toEqual([{ ...usual, condition: 'EX', quantity: 1 }])
  await ok(await client.v1.me.trades[':id'].$delete({ param: { id: String(swap.id) }, query: { undo: 'false' } }, yugi))
  expect(await collectionOf(yugi)).toEqual({ [CAT]: [1, 0], [dog]: [1, 0] })
})

test('everything someone is told is on their list, until they have seen it', async () => {
  push.sent = []
  const [yugi, joey] = [await signIn(), await signIn('joey')]
  const get = async (as: As) => ok(await client.v1.me.notifications.$get({}, as))
  const friend = (as: As, name: string) => client.v1.me.friends[':name'].$put({ param: { name } }, as)
  await ok(await client.v1.me.push.$post({ json: { endpoint: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh: 'p', auth: 'a' } } }, yugi))
  await ok(await friend(joey, 'yugi'))
  await vi.waitFor(async () => expect((await get(yugi)).unseen).toBe(1))
  await vi.waitFor(() => expect(push.sent).toHaveLength(1)) // a friend request is pushed
  const { notifications: [asked] } = await get(yugi)
  expect(asked).toMatchObject({ title: 'joey wants to be your friend', tag: 'friend:joey', seen: false })
  // Accepted, so it needs no attention any more; the other one is told.
  await ok(await friend(yugi, 'joey'))
  expect((await get(yugi)).unseen).toBe(0)
  await vi.waitFor(async () => expect((await get(joey)).notifications).toMatchObject([{ title: 'yugi is your friend now' }]))
  const last = (await get(joey)).notifications[0]!.id
  await ok(await client.v1.me.notifications.seen.$put({ json: { last } }, joey))
  expect(await get(joey)).toMatchObject({ unseen: 0, notifications: [{ seen: true }] })
  await ok(await client.v1.me.notifications.$delete({}, joey))
  expect((await get(joey)).notifications).toEqual([])

  // Several messages are one notification, which is gone once they are read.
  const write = async (text: string) => ok(await client.v1.me.friends[':name'].messages.$post({ param: { name: 'yugi' }, json: { text } }, joey))
  await write('Hi')
  await vi.waitFor(async () => expect((await get(yugi)).unseen).toBe(1))
  const { id } = await write('Trade?')
  await vi.waitFor(async () => expect((await get(yugi)).notifications[0]).toMatchObject({ body: 'Trade?' }))
  expect((await get(yugi)).unseen).toBe(1)
  await ok(await client.v1.me.friends[':name'].read.$put({ param: { name: 'joey' }, json: { last: id } }, yugi))
  expect((await get(yugi)).unseen).toBe(0)
})

test('people are told once when a card costs what they wait for', async () => {
  const yugi = await signIn()
  await catWithPrice()
  await setCatPrice(8)
  const wait = (direction: 'BELOW' | 'ABOVE', price: number) => client.v1.me.targets.$post({ json: { cardId: CAT, direction, price } }, yugi)
  const targets = async () => (await ok(await client.v1.me.targets.$get({ query: { game: 'MTG' } }, yugi))).targets
  expect((await wait('BELOW', 9)).status).toBe(400) // it does already
  await ok(await wait('BELOW', 5))
  await ok(await wait('ABOVE', 20))
  const { cursor } = await ok(await client.v1.me.news.$get({ query: {} }, yugi))
  await sendAlerts()
  expect(await targets()).toMatchObject([{ direction: 'ABOVE', now: 8, reachedPrice: null }, { direction: 'BELOW', reachedPrice: null }])
  await setCatPrice(4.5)
  await sendAlerts()
  await sendAlerts()
  const { notifications } = await ok(await client.v1.me.notifications.$get({}, yugi))
  expect(notifications).toMatchObject([{ title: 'Cat Collector now costs €4.50', body: 'You wanted to know when it is at most €5.00.' }])
  const told = await ok(await client.v1.me.news.$get({ query: { cursor } }, yugi))
  expect(told.notifications).toHaveLength(1)
  expect((await ok(await client.v1.me.news.$get({ query: { cursor: told.cursor } }, yugi))).notifications).toEqual([])
  // Apps that were there before have a cursor without this part.
  expect((await client.v1.me.news.$get({ query: { cursor: cursor.split('.').slice(0, 3).join('.') } }, yugi)).status).toBe(200)
  const [above, below] = await targets()
  expect(below).toMatchObject({ reachedPrice: 4.5, reachedOn: daysAgo(0) })
  await ok(await client.v1.me.targets[':id'].$delete({ param: { id: String(above!.id) } }, yugi))
  expect(await targets()).toHaveLength(1)
})

test('a public page shows public lists and decks, and only once it is turned on', async () => {
  const [yugi, joey] = [await signIn(), await signIn('joey')]
  await catWithPrice()
  await makeList(yugi, { name: 'For trade', type: 'TRADE', public: true })
  await makeList(yugi, { name: 'Secret', type: 'TRADE' })
  await makeDeck(yugi, { game: 'MTG', format: 'CASUAL', public: true, text: '1 Cat Collector' })
  const page = (as?: As) => client.v1.people[':name'].$get({ param: { name: 'Yugi' } }, as)
  expect((await page()).status).toBe(404)
  expect(await ok(await page(yugi))).toMatchObject({ mine: true, public: false })
  await ok(await client.v1.me.profile.$put({ json: { public: true, about: ' Hello ' } }, yugi))
  const shown = await ok(await page())
  expect(shown).toMatchObject({ username: 'yugi', about: 'Hello', mine: false, signedIn: false, decks: [{ name: 'Heroes', cards: 1 }] })
  expect(shown.lists.map((l) => l.name)).toEqual(['For trade'])
  await ok(await client.v1.me.blocked[':name'].$put({ param: { name: 'joey' } }, yugi))
  expect((await page(joey)).status).toBe(404)
})
