CREATE TABLE "deleted_accounts" (
	"clerk_id" text PRIMARY KEY NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
