import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { sql } from 'drizzle-orm'
import { testClient } from 'hono/testing'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../src/db.js'
import app, { type AppType } from '../src/index.js'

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
  'cards/search?q=set%3Afdn': {
    data: [
      { id: 'cat', name: 'Cat', collector_number: '7', rarity: 'common', type_line: 'Creature', mana_cost: '{W}', power: '1', toughness: '1' },
      { id: 'dog', name: 'Dog', collector_number: '8', rarity: 'rare', type_line: 'Creature' },
    ],
  },
}
const fetchMock = vi.fn(async (input: string | URL) => {
  const url = String(input)
  const match = Object.keys(upstream).find((k) => url.includes(k))
  return match ? Response.json(upstream[match]) : new Response('{}', { status: 404 })
})
vi.stubGlobal('fetch', fetchMock)

const BLUE_EYES = 'ygo:SDBE:89631139'
const client = testClient(app as AppType)

beforeAll(() => migrate(db, { migrationsFolder: './migrations' }))
beforeEach(async () => {
  await db.execute(sql`truncate users, sessions, user_items, sets, cards, precons, precon_cards`)
  fetchMock.mockClear()
})
afterAll(() => db.$client.end())

async function register(username = 'yugi') {
  const res = await client.v1.auth.register.$post({ json: { username, password: 'heart-of-the-cards' } })
  expect(res.status).toBe(201)
  const { token } = (await res.json()) as { token: string }
  return { headers: { Authorization: `Bearer ${token}` } }
}
/** The body of a response that must have succeeded. */
async function ok<R extends { ok: boolean; json(): Promise<unknown> }>(res: R) {
  expect(res.ok).toBe(true)
  return (await res.json()) as Exclude<Awaited<ReturnType<R['json']>>, { error: string }>
}
const entry = (quantity: number) => ({ quantity, foilQuantity: 0, updatedAt: 1 })
type Sync = Parameters<typeof client.v1.me.sync.$post>[0]['json']
async function sync(as: { headers: Record<string, string> }, json: Sync) {
  const res = await client.v1.me.sync.$post({ json }, as)
  return ok(res)
}

test('accounts: duplicate names, wrong passwords, sign-out', async () => {
  const yugi = await register('Yugi')
  const again = await client.v1.auth.register.$post({ json: { username: 'YUGI', password: 'another-password' } })
  expect(again.status).toBe(409)
  const short = await client.v1.auth.register.$post({ json: { username: 'kaiba', password: 'short' } })
  expect(await short.json()).toEqual({ error: 'Passwords need at least 8 characters.' })

  const login = (password: string) => client.v1.auth.login.$post({ json: { username: 'yugi', password } })
  expect((await login('nope')).status).toBe(401)
  expect((await login('heart-of-the-cards')).status).toBe(200)

  await client.v1.auth.logout.$post({}, yugi)
  expect((await client.v1.me.sync.$post({ json: { since: 0, changes: [] } }, yugi)).status).toBe(401)
  expect((await client.v1.me.sync.$post({ json: { since: 0, changes: [] } })).status).toBe(401)
})

test('ten wrong passwords lock the account, even for the right one', async () => {
  await register()
  const login = (password: string) => client.v1.auth.login.$post({ json: { username: 'yugi', password } })
  for (let i = 0; i < 10; i++) expect((await login('nope')).status).toBe(401)
  expect((await login('heart-of-the-cards')).status).toBe(429)
})

test('sync carries changes and removals between devices, and only to their owner', async () => {
  const phone = await register()
  const kaiba = await register('kaiba')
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
  const yugi = await register()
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
      manaOrStats: 'ATK 3000 / DEF 2500 • LV 8', description: 'Legendary dragon.', imageUrl: 'https://img/be.jpg',
    },
  ])
})

test('a set renamed by the daily refresh is downloaded again', async () => {
  await client.v1.catalog.sets.$get({ query: {} })
  const get = async () => ok(await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'ygo:SDBE' } }))
  await get()
  await db.execute(sql`update sets set name = 'Old Name' where id = 'ygo:SDBE'`)
  const refresh = () => app.request('/cron/refresh-catalog', { headers: { Authorization: 'Bearer cron-secret' } })
  const downloads = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('cardset=')).length
  expect((await refresh()).status).toBe(200)
  expect((await get()).set.name).toBe('Structure Deck: Blue-Eyes')
  expect(downloads()).toBe(2)
  await refresh() // nothing changed, so nothing to download
  await get()
  expect(downloads()).toBe(2)
})

test('web edits reach the phone, and simultaneous taps all count', async () => {
  const yugi = await register()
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
  const yugi = await register()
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
  const yugi = await register()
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
  const add = (cardId: string | null, cardName: string) =>
    client.v1.me.lists.$post({ json: { listType: 'WANT', foil: false, cardId, cardName, game: 'YUGIOH', delta: 1 } }, yugi)
  await add(BLUE_EYES, 'Blue-Eyes White Dragon')
  await add(null, 'Dark Magician')
  await add(null, 'dark magician')
  const { entries } = await ok(await client.v1.me.lists.$get({ query: { game: 'YUGIOH' } }, yugi))
  expect(entries).toMatchObject([
    { cardName: 'Blue-Eyes White Dragon', card: { rarity: 'Ultra Rare', setCode: 'SDBE' }, quantity: 1 },
    { entryKey: 'any:YUGIOH:dark magician', card: null, quantity: 2 },
  ])
  const collection = await ok(await client.v1.me.collection.$get({ query: { game: 'YUGIOH' } }, yugi))
  expect(collection.cards).toMatchObject([{ name: 'Kuriboh', setName: 'My deck', setCode: 'PRE-ABC' }])
})

test('a custom precon can be typed in and added at once', async () => {
  const yugi = await register()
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

test('cards say how many are on each list, and lists how many are owned', async () => {
  const yugi = await register()
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.catalog.sets[':id'].cards.$get({ param: { id: 'mtg:fdn' } })
  await client.v1.me.collection.$post({ json: { cardId: 'mtg:fdn:cat', delta: 2 } }, yugi)
  const list = (listType: 'WANT' | 'TRADE', cardId: string | null, foil = false) =>
    client.v1.me.lists.$post({ json: { listType, foil, cardId, cardName: 'Cat', game: 'MTG', delta: 1 } }, yugi)
  await list('TRADE', 'mtg:fdn:cat')
  await list('TRADE', 'mtg:fdn:cat', true) // foils are listed apart
  await list('WANT', null)
  const set = await ok(await client.v1.me.sets[':id'].$get({ param: { id: 'mtg:fdn' } }, yugi))
  expect(set.cards[0]).toMatchObject({ name: 'Cat', setCode: 'FDN', quantity: 2, want: 0, trade: 1 })
  const { entries } = await ok(await client.v1.me.lists.$get({ query: { game: 'MTG' } }, yugi))
  expect(entries.map((e) => [e.listType, e.foil, e.owned])).toEqual([
    ['WANT', false, 2],
    ['TRADE', false, 2],
    ['TRADE', true, 2],
  ])
})

test("a friend's list is resolved and compared with the user's own cards", async () => {
  const yugi = await register()
  await client.v1.catalog.sets.$get({ query: {} })
  await client.v1.me.collection.$post({ json: { cardId: 'mtg:fdn:dog', delta: 3 } }, yugi)
  await client.v1.me.lists.$post(
    { json: { listType: 'WANT', foil: false, cardId: null, cardName: 'cat', game: 'MTG', delta: 2 } },
    yugi,
  )
  const line = (name: string, setCode: string | null = null, collectorNumber: string | null = null) => ({ name, setCode, collectorNumber })
  const { entries } = await ok(
    await client.v1.me['shared-list'].$post(
      // The set was never opened, so its cards have to be downloaded to know their names.
      { json: { game: 'MTG', lines: [line('', 'fdn', '7'), line('Dog'), line('', 'XXX', '1'), line('Dog // Wolf')] } },
      yugi,
    ),
  )
  expect(entries).toMatchObject([
    { name: 'Cat', want: 2, trade: 0, owned: 0, card: { id: 'mtg:fdn:cat', setCode: 'FDN' } },
    { name: 'Dog', want: 0, owned: 3, card: { quantity: 3 } },
    { name: 'XXX #1', want: 0, owned: 0, card: null },
    { name: 'Dog // Wolf', owned: 3 },
  ])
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
  const yugi = await register()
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

test('the catalog refresh needs the cron secret', async () => {
  expect((await app.request('/cron/refresh-catalog')).status).toBe(401)
  const ok = await app.request('/cron/refresh-catalog', { headers: { Authorization: 'Bearer cron-secret' } })
  expect(ok.status).toBe(200)
})
