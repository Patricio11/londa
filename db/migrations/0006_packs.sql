CREATE TABLE "packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"month" text NOT NULL,
	"generated_by_member_id" uuid NOT NULL,
	"generated_by_label" text NOT NULL,
	"generated_at" timestamp with time zone NOT NULL,
	"signed_by_member_id" uuid,
	"signed_by_label" text,
	"signed_at" timestamp with time zone,
	"html" text,
	"hash" text,
	CONSTRAINT "packs_org_month" UNIQUE("org_id","month")
);
--> statement-breakpoint
ALTER TABLE "packs" ADD CONSTRAINT "packs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "packs" ADD CONSTRAINT "packs_generated_by_member_id_org_members_id_fk" FOREIGN KEY ("generated_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "packs" ADD CONSTRAINT "packs_signed_by_member_id_org_members_id_fk" FOREIGN KEY ("signed_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
UPDATE "orgs" SET "licence_number" = 'SAMPLE-0000', "licensing_board" = 'Sample licensing board' WHERE "is_sample" AND "licence_number" IS NULL;
