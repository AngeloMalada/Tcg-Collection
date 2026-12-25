ALTER TABLE "users" ADD COLUMN "tier" text DEFAULT 'LEGACY' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_tier" CHECK ("users"."tier" in ('LEGACY', 'FREE', 'PREMIUM'));