-- Yu-Gi-Oh! boxes with fixed contents are precons too. The catalog refresh adds them to a new database.
INSERT INTO "precons" ("id", "game", "name", "category", "release_year", "set_code", "description")
SELECT 'precon:ygo:set:' || "code", "game", "name", 'Box Set', left("release_date", 4)::int, "code",
  'Official Yu-Gi-Oh! Box Set (' || "official_count" || ' cards).' ||
  CASE WHEN "name" ILIKE 'speed duel%' THEN ' The Secret Rares that differ from box to box are not included.' ELSE '' END
FROM "sets"
WHERE "id" IN ('ygo:DUDE', 'ygo:NKRT', 'ygo:KC01', 'ygo:TBC1', 'ygo:AC18', 'ygo:AC19', 'ygo:SBCB', 'ygo:SBC1', 'ygo:SGX1', 'ygo:SGX2', 'ygo:SGX3')
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- This downloads them again, to know of which cards there is more than one.
UPDATE "sets" SET "loaded_official_count" = NULL WHERE "id" IN (SELECT 'ygo:' || "set_code" FROM "precons" WHERE "game" = 'YUGIOH' AND "category" = 'Box Set');
