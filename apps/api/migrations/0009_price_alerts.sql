CREATE TABLE "card_prices" (
	"card_id" text NOT NULL,
	"day" date NOT NULL,
	"price" real NOT NULL,
	CONSTRAINT "card_prices_card_id_day_pk" PRIMARY KEY("card_id","day")
);
--> statement-breakpoint
CREATE TABLE "price_alerts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_alerts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"source" text NOT NULL,
	"game" text NOT NULL,
	"card_id" text,
	"card_name" text NOT NULL,
	"foil" boolean NOT NULL,
	"from" real NOT NULL,
	"to" real NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_watches" (
	"user_id" uuid NOT NULL,
	"source" text NOT NULL,
	"prices" jsonb NOT NULL,
	CONSTRAINT "price_watches_user_id_source_pk" PRIMARY KEY("user_id","source")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"endpoint" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "server_keys" (
	"name" text PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "magic_products" ADD COLUMN "week" real;--> statement-breakpoint
ALTER TABLE "magic_products" ADD COLUMN "month" real;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "alert_collection" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "alert_wants" integer;--> statement-breakpoint
ALTER TABLE "price_alerts" ADD CONSTRAINT "price_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_watches" ADD CONSTRAINT "price_watches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_alerts_user_id_id_index" ON "price_alerts" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_id_index" ON "push_subscriptions" USING btree ("user_id");