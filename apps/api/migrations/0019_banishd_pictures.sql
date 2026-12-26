-- The API moved to a new address.
UPDATE "cards" SET "image_url" = replace("image_url", 'https://sidedecked-api.vercel.app/', 'https://banishd-api.vercel.app/') WHERE "image_url" LIKE 'https://sidedecked-api.vercel.app/%';--> statement-breakpoint
UPDATE "meta_pages" SET "data" = replace("data"::text, 'https://sidedecked-api.vercel.app/', 'https://banishd-api.vercel.app/')::jsonb WHERE "data"::text LIKE '%https://sidedecked-api.vercel.app/%';
