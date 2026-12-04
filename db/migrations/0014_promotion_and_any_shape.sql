ALTER TABLE "import_mappings" ADD COLUMN "reading" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "reading" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "profile" jsonb;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "promo_products" jsonb DEFAULT '{"on":["sports","horse_racing","lucky_numbers"],"granted":[]}'::jsonb NOT NULL;