CREATE TABLE "actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"week_id" text NOT NULL,
	"player_code" text NOT NULL,
	"action" text NOT NULL,
	"note" text NOT NULL,
	"by_member_id" uuid NOT NULL,
	"by_label" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"org_id" uuid NOT NULL,
	"week_id" text NOT NULL,
	"list" text NOT NULL,
	"player_code" text NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"assigned_by_member_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone NOT NULL,
	CONSTRAINT "assignments_org_id_week_id_list_player_code_pk" PRIMARY KEY("org_id","week_id","list","player_code")
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"week_id" text NOT NULL,
	"player_code" text NOT NULL,
	"channel" text NOT NULL,
	"offer" text NOT NULL,
	"by_member_id" uuid NOT NULL,
	"by_label" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actions" ADD CONSTRAINT "actions_by_member_id_org_members_id_fk" FOREIGN KEY ("by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_owner_member_id_org_members_id_fk" FOREIGN KEY ("owner_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_member_id_org_members_id_fk" FOREIGN KEY ("assigned_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_by_member_id_org_members_id_fk" FOREIGN KEY ("by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "actions_week_idx" ON "actions" USING btree ("org_id","week_id","player_code");--> statement-breakpoint
CREATE INDEX "actions_player_idx" ON "actions" USING btree ("org_id","player_code");--> statement-breakpoint
CREATE INDEX "contacts_week_idx" ON "contacts" USING btree ("org_id","week_id","player_code");--> statement-breakpoint
CREATE INDEX "contacts_player_idx" ON "contacts" USING btree ("org_id","player_code");