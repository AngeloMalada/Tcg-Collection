import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { MarketProduct } from './cardmarket.js'
import type { Condition, CopyGroup, Language } from './copies.js'
import type { DeckEntry } from './decks.js'
import type { MagicRules } from './rules.js'
import { TIERS } from './tiers.js'
import type { TradedCard } from './trades.js'

export type Game = 'YUGIOH' | 'MTG'

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' })

// --- Accounts ---

export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Who this is at Clerk, where people sign in. Null for an account from before that was never moved. */
    clerkId: text('clerk_id').unique(),
    /** As chosen at Clerk. Always stored lower-cased. */
    username: text().notNull().unique(),
    /** Bumped once per write to this user's items; clients sync by asking for everything after a rev. */
    rev: integer().notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** From how many percent on a price change of a card is worth an alert (see alerts.ts); null for none. */
    alertCollection: integer('alert_collection'),
    alertWants: integer('alert_wants'),
    /** Who has premium features, see tiers.ts. Accounts from before the premium model are LEGACY. */
    tier: text({ enum: TIERS }).notNull().default('LEGACY'),
    /** Whether anyone may see their page with their public lists and decks (see profiles.ts). */
    publicProfile: boolean('public_profile').notNull().default(false),
    /** What they say about themselves there. */
    about: text().notNull().default(''),
  },
  (t) => [check('users_tier', sql`${t.tier} in ('LEGACY', 'FREE', 'PREMIUM')`)],
)

/** Accounts that were just deleted: a session token of theirs stays valid for a minute, and must not make a new one. */
export const deletedAccounts = pgTable('deleted_accounts', {
  clerkId: text('clerk_id').primaryKey(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Everything a user owns or marked, one row per thing. `kind` + `key` + `data` are described in
 * items.ts. Deleted rows are kept as tombstones so other devices learn about the removal.
 */
export const userItems = pgTable(
  'user_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    key: text().notNull(),
    /** Null for a tombstone. */
    data: jsonb(),
    rev: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind, t.key] }),
    index().on(t.userId, t.rev),
    // Links name a list by its id alone, so no two users may have the same one.
    uniqueIndex('user_items_list_id_idx').on(t.key).where(sql`${t.kind} = 'card_list'`),
  ],
)

/** The uploads of devices that were stored, so that one sent twice counts once (see syncItems). */
export const syncBatches = pgTable(
  'sync_batches',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    id: uuid().notNull(),
    storedAt: timestamp('stored_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
)

/** The last file with cards each user imported, for taking it back. */
export const lastImports = pgTable('last_imports', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** By card id: how many copies the import added, and how many of those are foil. */
  added: jsonb().$type<Record<string, [quantity: number, foil: number]>>().notNull(),
  /** The copies of those cards before and after, by card id. Null for an import from before there were kinds of copies. */
  before: jsonb().$type<Record<string, CopyGroup[]>>(),
  after: jsonb().$type<Record<string, CopyGroup[]>>(),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Who may see a private list. */
export const listShares = pgTable(
  'list_shares',
  {
    listId: text('list_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.listId, t.userId] }), index().on(t.userId)],
)

/** Lists of other people that a user keeps an eye on. */
export const listFollows = pgTable(
  'list_follows',
  {
    listId: text('list_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.listId, t.userId] }), index().on(t.userId)],
)

/** Friends, and requests to be one (see friends.ts). One row for two people. */
export const friendships = pgTable(
  'friendships',
  {
    fromId: uuid('from_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toId: uuid('to_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** WITHDRAWN is for a request taken back after it was declined. */
    state: text().$type<'SENT' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN'>().notNull(),
    /** When they asked or were accepted, in milliseconds. */
    changedAt: bigint('changed_at', { mode: 'number' }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.fromId, t.toId] }), index().on(t.toId)],
)

/** What friends write to each other (see chat.ts). */
export const messages = pgTable(
  'messages',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    fromId: uuid('from_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toId: uuid('to_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text().notNull(),
    /** In milliseconds. */
    sentAt: bigint('sent_at', { mode: 'number' }).notNull(),
  },
  (t) => [
    index('messages_chat_idx').on(sql`least(${t.fromId}, ${t.toId})`, sql`greatest(${t.fromId}, ${t.toId})`, t.id),
    index().on(t.toId, t.id),
    index().on(t.fromId, t.sentAt),
  ],
)

/** The last message of a friend that a user has seen. */
export const chatReads = pgTable(
  'chat_reads',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    friendId: uuid('friend_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    last: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.friendId] }), index().on(t.friendId)],
)

/** People a user wants nothing to do with (see blocks.ts). */
export const blocks = pgTable(
  'blocks',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.blockedId] }), index().on(t.blockedId)],
)

/** What users reported about each other, for the operator to look at (see blocks.ts). */
export const reports = pgTable(
  'reports',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Null once that account is deleted. */
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    reportedId: uuid('reported_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text().notNull(),
    /** What the reported person wrote last, because they can delete it. */
    messages: jsonb().$type<{ text: string; sentAt: number }[]>().notNull(),
    reportedAt: timestamp('reported_at', { withTimezone: true }).notNull().defaultNow(),
    /** Set by the operator once dealt with. */
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (t) => [index().on(t.reportedId), index().on(t.reporterId)],
)

/** What a user's cards of a game were worth on a day (see portfolio.ts). */
export const portfolioDays = pgTable(
  'portfolio_days',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    game: text().$type<Game>().notNull(),
    day: date({ mode: 'string' }).notNull(),
    /** In euros. */
    value: doublePrecision().notNull(),
    copies: integer().notNull(),
    /** By card id, or `foil ${id}` for its foil copies: how many copies, and the price of one. */
    cards: jsonb().$type<Record<string, [quantity: number, price: number]>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.game, t.day] })],
)

// --- Price alerts (see alerts.ts) ---

export type AlertSource = 'COLLECTION' | 'WANTS'

const ownerId = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })

/** The prices that new ones are compared with: those of the last alert, or of when the user began to watch the card. */
export const priceWatches = pgTable(
  'price_watches',
  {
    userId: ownerId(),
    source: text().$type<AlertSource>().notNull(),
    prices: jsonb().$type<Record<string, number>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.source] })],
)

export const priceAlerts = pgTable(
  'price_alerts',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: ownerId(),
    day: date({ mode: 'string' }).notNull(),
    source: text().$type<AlertSource>().notNull(),
    game: text().$type<Game>().notNull(),
    /** Null for any version of the card. */
    cardId: text('card_id'),
    cardName: text('card_name').notNull(),
    foil: boolean().notNull(),
    from: real().notNull(),
    to: real().notNull(),
  },
  (t) => [index().on(t.userId, t.id)],
)

/** The browsers that show a user notifications. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    endpoint: text().primaryKey(),
    userId: ownerId(),
    p256dh: text().notNull(),
    auth: text().notNull(),
  },
  (t) => [index().on(t.userId)],
)

/** Keys the server made for itself (see push.ts). */
export const serverKeys = pgTable('server_keys', {
  name: text().primaryKey(),
  data: jsonb().notNull(),
})

/** When each of the daily jobs last ran, and how that went (see jobs.ts). */
export const jobRuns = pgTable('job_runs', {
  name: text().primaryKey(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  /** Null until it has succeeded once. */
  succeededAt: timestamp('succeeded_at', { withTimezone: true }),
  /** What went wrong the last time, if anything. */
  error: text(),
})

/** How often somebody asked for something in the current minute (see limits.ts). */
export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  minute: integer().notNull(),
  requests: integer().notNull(),
})

// --- Shared card catalog, filled from Scryfall, MTGJSON and YGOPRODeck ---

export const sets = pgTable(
  'sets',
  {
    id: text().primaryKey(),
    game: text().$type<Game>().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    releaseDate: text('release_date').notNull(),
    /** Card count the upstream catalog advertises. */
    officialCount: integer('official_count').notNull(),
    /** The advertised count when the cards were last downloaded; null until then. */
    loadedOfficialCount: integer('loaded_official_count'),
    /** How many cards the download actually returned. */
    loadedCount: integer('loaded_count'),
    setType: text('set_type').notNull(),
    iconUrl: text('icon_url'),
    /** Everything sold or given away under this code: the set itself, promos, special editions. Only Yu-Gi-Oh!. */
    products: text().array().notNull().default([]),
  },
  (t) => [index().on(t.game)],
)

export const cards = pgTable(
  'cards',
  {
    id: text().primaryKey(),
    setId: text('set_id').notNull(),
    game: text().$type<Game>().notNull(),
    name: text().notNull(),
    collectorNumber: text('collector_number').notNull(),
    rarity: text().notNull(),
    cardType: text('card_type').notNull(),
    manaOrStats: text('mana_or_stats').notNull(),
    description: text().notNull(),
    imageUrl: text('image_url'),
    /** Which of the products of its set it is from, if not the set itself. */
    product: text(),
    /** How many of it are in the deck, if the set is one. */
    copies: integer().notNull().default(1),
  },
  (t) => [index().on(t.setId), index('cards_name_idx').on(t.game, sql`lower(${t.name})`)],
)

export const precons = pgTable(
  'precons',
  {
    id: text().primaryKey(),
    game: text().$type<Game>().notNull(),
    name: text().notNull(),
    category: text().notNull(),
    releaseYear: integer('release_year').notNull(),
    setCode: text('set_code').notNull(),
    description: text().notNull(),
    deckFileName: text('deck_file_name'),
    cardsLoaded: boolean('cards_loaded').notNull().default(false),
  },
  (t) => [index().on(t.game)],
)

export const preconCards = pgTable(
  'precon_cards',
  {
    preconId: text('precon_id')
      .notNull()
      .references(() => precons.id, { onDelete: 'cascade' }),
    cardId: text('card_id').notNull(),
    quantity: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.preconId, t.cardId] })],
)

/** The names of all cards of a game, for searching them. */
export const cardNames = pgTable('card_names', {
  game: text().$type<Game>().primaryKey(),
  names: jsonb().$type<string[]>().notNull(),
})

/** The Yu-Gi-Oh! singles on Cardmarket, by card name (see cardmarket.ts). */
export const marketProducts = pgTable('market_products', {
  nameKey: text('name_key').primaryKey(),
  products: jsonb().$type<MarketProduct[]>().notNull(),
})

/** What Cardmarket may call each of its Yu-Gi-Oh! expansions. */
export const marketExpansions = pgTable('market_expansions', {
  id: integer().primaryKey(),
  names: jsonb().$type<string[]>().notNull(),
})

/** The Magic singles on Cardmarket with their prices in euros. */
export const magicProducts = pgTable(
  'magic_products',
  {
    id: integer().primaryKey(),
    /** Null for what is no answer to "any version of this card", see prices.ts. */
    nameKey: text('name_key'),
    price: real(),
    foilPrice: real('foil_price'),
    /** What it sold for on average in the last 7 and 30 days. */
    week: real(),
    month: real(),
  },
  (t) => [index().on(t.nameKey)],
)

/**
 * What cards cost over time, of all that someone has, wants or looked at. Only the days on which a
 * price was another than before.
 */
export const cardPrices = pgTable(
  'card_prices',
  {
    cardId: text('card_id').notNull(),
    day: date({ mode: 'string' }).notNull(),
    price: real().notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.day] })],
)

/** Which Cardmarket product a Magic card is, filled as prices are asked for. Null when it has none. */
export const magicProductIds = pgTable('magic_product_ids', {
  scryfallId: text('scryfall_id').primaryKey(),
  productId: integer('product_id'),
})

/** What was last read about tournament decks (see meta.ts): the ranking, an archetype's decks, or a decklist. */
export const metaPages = pgTable('meta_pages', {
  key: text().primaryKey(),
  data: jsonb().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
})

/** The Yu-Gi-Oh! card pictures we have, by the number YGOPRODeck gives them (see pictures.ts). */
export const pictures = pgTable('pictures', {
  id: integer().primaryKey(),
  data: bytea().notNull(),
})

/** What people paid for their cards (see purchases.ts). */
export const purchases = pgTable(
  'purchases',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cardId: text('card_id').notNull(),
    copies: integer().notNull(),
    /** In euros, of one copy. */
    price: doublePrecision().notNull(),
    /** The trade that brought the copies, if one did. */
    tradeId: integer('trade_id').references(() => trades.id, { onDelete: 'cascade' }),
  },
  (t) => [index().on(t.userId, t.cardId), index().on(t.tradeId)],
)

// --- Copies, binders, decks, trades: only on the server, never part of the sync ---

/** Where people keep their cards. */
export const binders = pgTable(
  'binders',
  {
    id: uuid().primaryKey(),
    userId: ownerId(),
    name: text().notNull(),
    kind: text().$type<'BINDER' | 'BOX'>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
)

/**
 * The copies in a collection that differ from the usual: near mint, English, in no binder. How many
 * there are in all says the collection item; those that are not here are the usual ones (see copies.ts).
 */
export const copies = pgTable(
  'copies',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: ownerId(),
    cardId: text('card_id').notNull(),
    foil: boolean().notNull(),
    condition: text().$type<Condition>().notNull(),
    language: text().$type<Language>().notNull(),
    binderId: uuid('binder_id').references(() => binders.id, { onDelete: 'cascade' }),
    quantity: integer().notNull(),
  },
  (t) => [index().on(t.userId, t.cardId), index().on(t.binderId)],
)

/** The last change each user made to many cards at once, for taking it back (see copies.ts). */
export const lastEdits = pgTable('last_edits', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  before: jsonb().$type<Record<string, CopyGroup[]>>().notNull(),
  after: jsonb().$type<Record<string, CopyGroup[]>>().notNull(),
  editedAt: timestamp('edited_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Decks that users build (see decks.ts). */
export const decks = pgTable(
  'decks',
  {
    id: uuid().primaryKey(),
    userId: ownerId(),
    game: text().$type<Game>().notNull(),
    name: text().notNull(),
    format: text().notNull(),
    public: boolean().notNull().default(false),
    cards: jsonb().$type<DeckEntry[]>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), index().on(t.game, t.updatedAt).where(sql`${t.public}`)],
)

/** Where Magic cards may be played, by name (see rules.ts). */
export const magicRules = pgTable('magic_rules', {
  nameKey: text('name_key').primaryKey(),
  data: jsonb().$type<MagicRules>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
})

/** Trades and sales, with what the cards were worth on that day (see trades.ts). */
export const trades = pgTable(
  'trades',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: ownerId(),
    game: text().$type<Game>().notNull(),
    /** With whom, in the user's own words. */
    partner: text().notNull(),
    note: text().notNull(),
    day: date({ mode: 'string' }).notNull(),
    given: jsonb().$type<TradedCard[]>().notNull(),
    received: jsonb().$type<TradedCard[]>().notNull(),
    /** In euros. */
    moneyIn: doublePrecision('money_in').notNull(),
    moneyOut: doublePrecision('money_out').notNull(),
  },
  (t) => [index().on(t.userId, t.game, t.day)],
)

/** Everything a user was told, for the list behind the bell (see notifications.ts). */
export const notifications = pgTable(
  'notifications',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: ownerId(),
    title: text().notNull(),
    body: text().notNull(),
    url: text().notNull(),
    tag: text().notNull(),
    /** In milliseconds. */
    sentAt: bigint('sent_at', { mode: 'number' }).notNull(),
    seen: boolean().notNull().default(false),
  },
  (t) => [index().on(t.userId, t.id)],
)

/** Prices people wait for (see targets.ts). */
export const priceTargets = pgTable(
  'price_targets',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: ownerId(),
    game: text().$type<Game>().notNull(),
    cardId: text('card_id').notNull(),
    foil: boolean().notNull(),
    direction: text().$type<'BELOW' | 'ABOVE'>().notNull(),
    /** In euros. */
    price: doublePrecision().notNull(),
    /** What it cost when it got there; null while waiting. */
    reachedPrice: doublePrecision('reached_price'),
    reachedOn: date('reached_on', { mode: 'string' }),
  },
  (t) => [index().on(t.userId, t.cardId), index().on(t.game).where(sql`${t.reachedPrice} is null`)],
)

export type SetRow = typeof sets.$inferSelect
export type CardRow = typeof cards.$inferSelect
export type PreconRow = typeof precons.$inferSelect
