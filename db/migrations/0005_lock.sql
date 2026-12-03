CREATE TABLE "locks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"kind" text NOT NULL,
	"level" text,
	"since" date NOT NULL,
	"last_harm_as_of" date,
	"created_at" timestamp with time zone NOT NULL,
	"placed_by_member_id" uuid,
	"placed_by_label" text,
	"place_note" text,
	"ended_at" timestamp with time zone,
	"ended_by_member_id" uuid,
	"ended_by_label" text,
	"end_note" text
);
--> statement-breakpoint
CREATE TABLE "promo_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"week_id" text NOT NULL,
	"filters" jsonb NOT NULL,
	"sentence" text NOT NULL,
	"matched" integer NOT NULL,
	"included" integer NOT NULL,
	"held_back" jsonb NOT NULL,
	"codes" text[] NOT NULL,
	"data_to" timestamp with time zone NOT NULL,
	"built_by_member_id" uuid NOT NULL,
	"built_by_label" text NOT NULL,
	"built_at" timestamp with time zone NOT NULL,
	"export_count" integer DEFAULT 0 NOT NULL,
	"last_exported_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "standing_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"import_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"detail" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "locks" ADD CONSTRAINT "locks_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locks" ADD CONSTRAINT "locks_placed_by_member_id_org_members_id_fk" FOREIGN KEY ("placed_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locks" ADD CONSTRAINT "locks_ended_by_member_id_org_members_id_fk" FOREIGN KEY ("ended_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_lists" ADD CONSTRAINT "promo_lists_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_lists" ADD CONSTRAINT "promo_lists_built_by_member_id_org_members_id_fk" FOREIGN KEY ("built_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standing_events" ADD CONSTRAINT "standing_events_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "standing_events" ADD CONSTRAINT "standing_events_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "locks_player_idx" ON "locks" USING btree ("org_id","player_code");--> statement-breakpoint
CREATE UNIQUE INDEX "locks_one_open" ON "locks" USING btree ("org_id","player_code","kind") WHERE ended_at is null;--> statement-breakpoint
CREATE INDEX "promo_lists_org_idx" ON "promo_lists" USING btree ("org_id","built_at");--> statement-breakpoint
CREATE INDEX "standing_events_player_idx" ON "standing_events" USING btree ("org_id","player_code","id");--> statement-breakpoint
CREATE INDEX "standing_events_kind_idx" ON "standing_events" USING btree ("org_id","kind");