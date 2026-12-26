CREATE TABLE "binders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "copies" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "copies_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"card_id" text NOT NULL,
	"foil" boolean NOT NULL,
	"condition" text NOT NULL,
	"language" text NOT NULL,
	"binder_id" uuid,
	"quantity" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"game" text NOT NULL,
	"name" text NOT NULL,
	"format" text NOT NULL,
	"public" boolean DEFAULT false NOT NULL,
	"cards" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "last_edits" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"edited_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "magic_rules" (
	"name_key" text PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notifications_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"url" text NOT NULL,
	"tag" text NOT NULL,
	"sent_at" bigint NOT NULL,
	"seen" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_targets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "price_targets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"game" text NOT NULL,
	"card_id" text NOT NULL,
	"foil" boolean NOT NULL,
	"direction" text NOT NULL,
	"price" double precision NOT NULL,
	"reached_price" double precision,
	"reached_on" date
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "trades_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
	"game" text NOT NULL,
	"partner" text NOT NULL,
	"note" text NOT NULL,
	"day" date NOT NULL,
	"given" jsonb NOT NULL,
	"received" jsonb NOT NULL,
	"money_in" double precision NOT NULL,
	"money_out" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "last_imports" ADD COLUMN "before" jsonb;--> statement-breakpoint
ALTER TABLE "last_imports" ADD COLUMN "after" jsonb;--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN "trade_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "public_profile" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "about" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "binders" ADD CONSTRAINT "binders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copies" ADD CONSTRAINT "copies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "copies" ADD CONSTRAINT "copies_binder_id_binders_id_fk" FOREIGN KEY ("binder_id") REFERENCES "public"."binders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decks" ADD CONSTRAINT "decks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "last_edits" ADD CONSTRAINT "last_edits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_targets" ADD CONSTRAINT "price_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "binders_user_id_index" ON "binders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "copies_user_id_card_id_index" ON "copies" USING btree ("user_id","card_id");--> statement-breakpoint
CREATE INDEX "copies_binder_id_index" ON "copies" USING btree ("binder_id");--> statement-breakpoint
CREATE INDEX "decks_user_id_index" ON "decks" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "decks_game_updated_at_index" ON "decks" USING btree ("game","updated_at") WHERE "decks"."public";--> statement-breakpoint
CREATE INDEX "notifications_user_id_id_index" ON "notifications" USING btree ("user_id","id");--> statement-breakpoint
CREATE INDEX "price_targets_user_id_card_id_index" ON "price_targets" USING btree ("user_id","card_id");--> statement-breakpoint
CREATE INDEX "price_targets_game_index" ON "price_targets" USING btree ("game") WHERE "price_targets"."reached_price" is null;--> statement-breakpoint
CREATE INDEX "trades_user_id_game_day_index" ON "trades" USING btree ("user_id","game","day");--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchases_trade_id_index" ON "purchases" USING btree ("trade_id");