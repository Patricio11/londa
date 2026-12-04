CREATE TABLE "pack_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"month" text NOT NULL,
	"html" text NOT NULL,
	"hash" text NOT NULL,
	"signed_by_label" text NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"audit_entries" integer,
	"audit_seal" text,
	"superseded_at" timestamp with time zone NOT NULL,
	"request_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"note" text NOT NULL,
	"asked_by_member_id" uuid NOT NULL,
	"asked_by_label" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"decided_by_member_id" uuid,
	"decided_by_label" text,
	"decided_at" timestamp with time zone,
	"decision_note" text
);
--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "reopened_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pack_issues" ADD CONSTRAINT "pack_issues_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pack_issues" ADD CONSTRAINT "pack_issues_request_id_platform_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."platform_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_requests" ADD CONSTRAINT "platform_requests_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_requests" ADD CONSTRAINT "platform_requests_asked_by_member_id_org_members_id_fk" FOREIGN KEY ("asked_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_requests" ADD CONSTRAINT "platform_requests_decided_by_member_id_org_members_id_fk" FOREIGN KEY ("decided_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pack_issues_org_month_idx" ON "pack_issues" USING btree ("org_id","month");--> statement-breakpoint
CREATE INDEX "platform_requests_org_idx" ON "platform_requests" USING btree ("org_id","status");--> statement-breakpoint
-- The demo's platform owner, for a sample operator that was seeded before there was one.
INSERT INTO "org_members" ("org_id", "display_name", "initials", "roles", "created_at")
SELECT o."id", 'Ayanda N', 'AN', ARRAY['platform_admin']::text[], o."created_at" FROM "orgs" o
WHERE o."is_sample" AND NOT EXISTS (SELECT 1 FROM "org_members" m WHERE m."org_id" = o."id" AND 'platform_admin' = ANY (m."roles"));
