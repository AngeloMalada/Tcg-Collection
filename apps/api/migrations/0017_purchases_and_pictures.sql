CREATE TABLE "pictures" (
	"id" integer PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "purchases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"card_id" text NOT NULL,
	"copies" integer NOT NULL,
	"price" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchases_user_id_card_id_index" ON "purchases" USING btree ("user_id","card_id");--> statement-breakpoint
-- The pictures at YGOPRODeck, by the address of our own copies.
UPDATE "cards" SET "image_url" = regexp_replace("image_url", '^https://images\.ygoprodeck\.com/images/cards_small/(\d+)\.jpg$', 'https://tcg-collection-api.vercel.app/v1/pictures/\1.jpg') WHERE "image_url" LIKE 'https://images.ygoprodeck.com/images/cards_small/%';--> statement-breakpoint
UPDATE "meta_pages" SET "data" = regexp_replace("data"::text, 'https://images\.ygoprodeck\.com/images/cards_small/(\d+)\.jpg', 'https://tcg-collection-api.vercel.app/v1/pictures/\1.jpg', 'g')::jsonb WHERE "data"::text LIKE '%images.ygoprodeck.com/images/cards_small/%';
