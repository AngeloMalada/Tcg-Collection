-- The API moved to a new address. The old one keeps working.
UPDATE "cards" SET "image_url" = replace("image_url", 'https://tcg-collection-api.vercel.app/', 'https://sidedecked-api.vercel.app/') WHERE "image_url" LIKE 'https://tcg-collection-api.vercel.app/%';--> statement-breakpoint
UPDATE "meta_pages" SET "data" = replace("data"::text, 'https://tcg-collection-api.vercel.app/', 'https://sidedecked-api.vercel.app/')::jsonb WHERE "data"::text LIKE '%https://tcg-collection-api.vercel.app/%';
