CREATE TABLE "flags" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"list" text NOT NULL,
	"signal_id" text NOT NULL,
	"values" jsonb NOT NULL,
	"observed_on" date NOT NULL,
	"silenced" boolean NOT NULL,
	CONSTRAINT "flags_run_player_signal" UNIQUE("run_id","player_code","signal_id")
);
--> statement-breakpoint
CREATE TABLE "rule_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"document" jsonb NOT NULL,
	"note" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rule_sets_org_version" UNIQUE("org_id","version")
);
--> statement-breakpoint
CREATE TABLE "run_players" (
	"org_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"keep_level" text NOT NULL,
	"protect_level" text NOT NULL,
	"keep_silenced" boolean NOT NULL,
	CONSTRAINT "run_players_run_id_player_code_pk" PRIMARY KEY("run_id","player_code")
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"week_id" text NOT NULL,
	"as_of" date NOT NULL,
	"rule_set_id" uuid NOT NULL,
	"rule_set_version" integer NOT NULL,
	"players_scored" integer NOT NULL,
	"stats" jsonb NOT NULL,
	"ran_at" timestamp with time zone NOT NULL,
	CONSTRAINT "runs_org_week" UNIQUE("org_id","week_id")
);
--> statement-breakpoint
-- Baselines are rebuilt from the raw rows, so the old ones are dropped instead of patched.
DELETE FROM "player_baselines";--> statement-breakpoint
ALTER TABLE "player_baselines" ADD COLUMN "longest_gap_days" integer;--> statement-breakpoint
ALTER TABLE "player_baselines" ADD COLUMN "market_weekdays" jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_sets" ADD CONSTRAINT "rule_sets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_sets" ADD CONSTRAINT "rule_sets_created_by_org_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_players" ADD CONSTRAINT "run_players_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_players" ADD CONSTRAINT "run_players_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_rule_set_id_rule_sets_id_fk" FOREIGN KEY ("rule_set_id") REFERENCES "public"."rule_sets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "flags_player_idx" ON "flags" USING btree ("org_id","player_code");--> statement-breakpoint
CREATE INDEX "run_players_player_idx" ON "run_players" USING btree ("org_id","player_code");