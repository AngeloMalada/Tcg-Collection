CREATE TABLE "market_expansions" (
	"id" integer PRIMARY KEY NOT NULL,
	"names" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_products" (
	"name_key" text PRIMARY KEY NOT NULL,
	"products" jsonb NOT NULL
);
