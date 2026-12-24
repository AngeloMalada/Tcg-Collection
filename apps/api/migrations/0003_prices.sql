CREATE TABLE "magic_product_ids" (
	"scryfall_id" text PRIMARY KEY NOT NULL,
	"product_id" integer
);
--> statement-breakpoint
CREATE TABLE "magic_products" (
	"id" integer PRIMARY KEY NOT NULL,
	"name_key" text,
	"price" real,
	"foil_price" real
);
--> statement-breakpoint
CREATE INDEX "magic_products_name_key_index" ON "magic_products" USING btree ("name_key");