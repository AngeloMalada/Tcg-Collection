CREATE TABLE "cards" (
	"id" text PRIMARY KEY NOT NULL,
	"set_id" text NOT NULL,
	"game" text NOT NULL,
	"name" text NOT NULL,
	"collector_number" text NOT NULL,
	"rarity" text NOT NULL,
	"card_type" text NOT NULL,
	"mana_or_stats" text NOT NULL,
	"description" text NOT NULL,
	"image_url" text
);
--> statement-breakpoint
CREATE TABLE "precon_cards" (
	"precon_id" text NOT NULL,
	"card_id" text NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "precon_cards_precon_id_card_id_pk" PRIMARY KEY("precon_id","card_id")
);
--> statement-breakpoint
CREATE TABLE "precons" (
	"id" text PRIMARY KEY NOT NULL,
	"game" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"release_year" integer NOT NULL,
	"set_code" text NOT NULL,
	"description" text NOT NULL,
	"deck_file_name" text,
	"cards_loaded" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sets" (
	"id" text PRIMARY KEY NOT NULL,
	"game" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"release_date" text NOT NULL,
	"official_count" integer NOT NULL,
	"loaded_official_count" integer,
	"loaded_count" integer,
	"set_type" text NOT NULL,
	"icon_url" text
);
--> statement-breakpoint
CREATE TABLE "user_items" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"data" jsonb,
	"rev" integer NOT NULL,
	CONSTRAINT "user_items_user_id_kind_key_pk" PRIMARY KEY("user_id","kind","key")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"rev" integer DEFAULT 0 NOT NULL,
	"failed_logins" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "precon_cards" ADD CONSTRAINT "precon_cards_precon_id_precons_id_fk" FOREIGN KEY ("precon_id") REFERENCES "public"."precons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_items" ADD CONSTRAINT "user_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cards_set_id_index" ON "cards" USING btree ("set_id");--> statement-breakpoint
CREATE INDEX "cards_name_idx" ON "cards" USING btree ("game",lower("name"));--> statement-breakpoint
CREATE INDEX "precons_game_index" ON "precons" USING btree ("game");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sets_game_index" ON "sets" USING btree ("game");--> statement-breakpoint
CREATE INDEX "user_items_user_id_rev_index" ON "user_items" USING btree ("user_id","rev");