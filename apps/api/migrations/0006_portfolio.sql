CREATE TABLE "portfolio_days" (
	"user_id" uuid NOT NULL,
	"game" text NOT NULL,
	"day" date NOT NULL,
	"value" double precision NOT NULL,
	"copies" integer NOT NULL,
	"cards" jsonb NOT NULL,
	CONSTRAINT "portfolio_days_user_id_game_day_pk" PRIMARY KEY("user_id","game","day")
);
--> statement-breakpoint
ALTER TABLE "portfolio_days" ADD CONSTRAINT "portfolio_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;