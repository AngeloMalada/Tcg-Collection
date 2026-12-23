CREATE TABLE "card_names" (
	"game" text PRIMARY KEY NOT NULL,
	"names" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "list_follows" (
	"list_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "list_follows_list_id_user_id_pk" PRIMARY KEY("list_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "list_shares" (
	"list_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "list_shares_list_id_user_id_pk" PRIMARY KEY("list_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "list_follows" ADD CONSTRAINT "list_follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_shares" ADD CONSTRAINT "list_shares_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_follows_user_id_index" ON "list_follows" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "list_shares_user_id_index" ON "list_shares" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_items_list_id_idx" ON "user_items" USING btree ("key") WHERE "user_items"."kind" = 'card_list';--> statement-breakpoint
-- The one want list and one trade list everybody had become lists of their own, one per game. The
-- old rows stay as they are. The ids match legacyListId() in src/items.ts.
UPDATE "users" SET "rev" = "rev" + 1 WHERE "id" IN (SELECT "user_id" FROM "user_items" WHERE "kind" = 'list' AND "data" IS NOT NULL);--> statement-breakpoint
INSERT INTO "user_items" ("user_id", "kind", "key", "data", "rev")
SELECT DISTINCT u."id", 'card_list',
  md5(u."id"::text || ':' || (i."data"->>'listType') || ':' || (i."data"->>'game'))::uuid::text,
  jsonb_build_object(
    'name', CASE i."data"->>'listType' WHEN 'WANT' THEN 'Want list' ELSE 'Trade list' END,
    'game', i."data"->>'game', 'type', i."data"->>'listType', 'public', false, 'createdAt', 0),
  u."rev"
FROM "user_items" i JOIN "users" u ON u."id" = i."user_id"
WHERE i."kind" = 'list' AND i."data" IS NOT NULL;--> statement-breakpoint
INSERT INTO "user_items" ("user_id", "kind", "key", "data", "rev")
SELECT u."id", 'list_card', l."id" || '|' || (i."data"->>'foil') || '|' || (i."data"->>'entryKey'),
  (i."data" - 'listType' - 'game') || jsonb_build_object('listId', l."id"),
  u."rev"
FROM "user_items" i JOIN "users" u ON u."id" = i."user_id"
CROSS JOIN LATERAL (
  SELECT md5(u."id"::text || ':' || (i."data"->>'listType') || ':' || (i."data"->>'game'))::uuid::text AS "id"
) l
WHERE i."kind" = 'list' AND i."data" IS NOT NULL;
