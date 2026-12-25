-- The version before 0015 stored the boxes once more while it was being replaced, by its own rules. This loads them again.
UPDATE "sets" SET "loaded_official_count" = NULL WHERE "id" IN (SELECT 'ygo:' || "set_code" FROM "precons" WHERE "game" = 'YUGIOH' AND "category" = 'Box Set');--> statement-breakpoint
UPDATE "precons" SET "cards_loaded" = false WHERE "game" = 'YUGIOH' AND "category" = 'Box Set';
