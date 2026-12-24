import { sql } from 'drizzle-orm'
import {
  boolean,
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

export type Game = 'YUGIOH' | 'MTG'

// --- Accounts ---

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  /** Always stored lower-cased. */
  username: text().notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  /** Bumped once per write to this user's items; clients sync by asking for everything after a rev. */
  rev: integer().notNull().default(0),
  failedLogins: integer('failed_logins').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the bearer token; the token itself is never stored. */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
)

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
  },
  (t) => [index().on(t.nameKey)],
)

/** Which Cardmarket product a Magic card is, filled as prices are asked for. Null when it has none. */
export const magicProductIds = pgTable('magic_product_ids', {
  scryfallId: text('scryfall_id').primaryKey(),
  productId: integer('product_id'),
})

export type SetRow = typeof sets.$inferSelect
export type CardRow = typeof cards.$inferSelect
export type PreconRow = typeof precons.$inferSelect
