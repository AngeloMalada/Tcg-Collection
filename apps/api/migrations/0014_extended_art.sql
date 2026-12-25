-- These sets have Ultra Rares with extended art, which were left out. This downloads them again.
UPDATE "sets" SET "loaded_official_count" = NULL WHERE "id" IN ('ygo:MAMS', 'ygo:MAMO');--> statement-breakpoint
-- Many rarities now have their own price instead of the cheapest one, which is no change to alert anyone about.
UPDATE "price_watches" SET "prices" = coalesce(
  (SELECT jsonb_object_agg(w."key", w."value") FROM jsonb_each("prices") w WHERE w."key" NOT LIKE 'ygo:%' AND w."key" NOT LIKE 'foil ygo:%'),
  '{}'
);
