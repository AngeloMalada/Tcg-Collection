ALTER TABLE "cards" ADD COLUMN "product" text;--> statement-breakpoint
ALTER TABLE "cards" ADD COLUMN "copies" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sets" ADD COLUMN "products" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
-- A card that a set has in several rarities was there in one of them only. This downloads the sets again,
-- when they are opened or by the daily job.
UPDATE "sets" SET "loaded_official_count" = NULL WHERE "game" = 'YUGIOH';--> statement-breakpoint
-- Some decks were read before all their cards were known. The old contents stay until a deck is opened.
UPDATE "precons" SET "cards_loaded" = false WHERE "game" = 'YUGIOH';--> statement-breakpoint
-- Prices are now of the rarity, not of the cheapest one, which is no change to alert anyone about.
UPDATE "price_watches" SET "prices" = coalesce(
  (SELECT jsonb_object_agg(w."key", w."value") FROM jsonb_each("prices") w WHERE w."key" NOT LIKE 'ygo:%' AND w."key" NOT LIKE 'foil ygo:%'),
  '{}'
);
