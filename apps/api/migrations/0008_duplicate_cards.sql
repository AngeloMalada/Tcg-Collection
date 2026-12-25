-- YGOPRODeck gave some cards another number, so they were in the catalog twice, and adding a deck added
-- both. Of each pair the higher id stays, as in the Android app (TcgDatabase.kt).
CREATE TEMPORARY TABLE "twins" AS
SELECT "id" AS "old", "kept" FROM (
  SELECT "id", max("id") OVER (PARTITION BY "set_id", "collector_number", lower("name")) AS "kept"
  FROM "cards" WHERE "game" = 'YUGIOH'
) c WHERE "id" <> "kept";--> statement-breakpoint
-- Every copy was added under both ids, so the counts are not added up.
CREATE TEMPORARY TABLE "twin_items" AS
SELECT o."user_id", o."kind", o."key" AS "old", t."kept",
  CASE WHEN k."data" IS NULL OR (o."data"->>'quantity')::int > (k."data"->>'quantity')::int THEN o."data" ELSE k."data" END AS "data"
FROM "user_items" o JOIN "twins" t ON t."old" = o."key"
LEFT JOIN "user_items" k ON k."user_id" = o."user_id" AND k."kind" = o."kind" AND k."key" = t."kept"
WHERE o."kind" IN ('collection', 'fav_card') AND o."data" IS NOT NULL;--> statement-breakpoint
UPDATE "users" SET "rev" = "rev" + 1 WHERE "id" IN (SELECT "user_id" FROM "twin_items");--> statement-breakpoint
INSERT INTO "user_items" ("user_id", "kind", "key", "data", "rev")
SELECT DISTINCT ON (i."user_id", i."kind", i."kept") i."user_id", i."kind", i."kept", i."data", u."rev"
FROM "twin_items" i JOIN "users" u ON u."id" = i."user_id"
ORDER BY i."user_id", i."kind", i."kept", (i."data"->>'quantity')::int DESC
ON CONFLICT ("user_id", "kind", "key") DO UPDATE SET "data" = excluded."data", "rev" = excluded."rev";--> statement-breakpoint
UPDATE "user_items" i SET "data" = NULL, "rev" = u."rev"
FROM "twin_items" t JOIN "users" u ON u."id" = t."user_id"
WHERE i."user_id" = t."user_id" AND i."kind" = t."kind" AND i."key" = t."old";--> statement-breakpoint
-- The recorded values counted them twice too.
UPDATE "portfolio_days" p SET
  "value" = round((p."value" - d."value")::numeric, 2)::float8,
  "copies" = p."copies" - d."copies",
  "cards" = p."cards" - d."ids"
FROM (
  SELECT p."user_id", p."game", p."day", array_agg(t."old") AS "ids",
    sum((p."cards"->t."old"->>0)::int) AS "copies",
    sum((p."cards"->t."old"->>0)::int * (p."cards"->t."old"->>1)::float8) AS "value"
  FROM "portfolio_days" p JOIN "twins" t ON p."cards" ? t."old" AND p."cards" ? t."kept"
  GROUP BY 1, 2, 3
) d
WHERE d."user_id" = p."user_id" AND d."game" = p."game" AND d."day" = p."day";--> statement-breakpoint
INSERT INTO "precon_cards" ("precon_id", "card_id", "quantity")
SELECT p."precon_id", t."kept", max(p."quantity") FROM "precon_cards" p JOIN "twins" t ON t."old" = p."card_id" GROUP BY 1, 2
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "precon_cards" WHERE "card_id" IN (SELECT "old" FROM "twins");--> statement-breakpoint
DELETE FROM "cards" WHERE "id" IN (SELECT "old" FROM "twins");--> statement-breakpoint
UPDATE "sets" s SET "loaded_count" = (SELECT count(*) FROM "cards" c WHERE c."set_id" = s."id")
WHERE s."loaded_count" IS NOT NULL AND s."id" IN (SELECT left("old", length("old") - position(':' in reverse("old"))) FROM "twins");--> statement-breakpoint
DROP TABLE "twin_items";--> statement-breakpoint
DROP TABLE "twins";
