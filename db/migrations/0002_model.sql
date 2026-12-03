CREATE TABLE "market_days" (
	"org_id" uuid NOT NULL,
	"market_group" text NOT NULL,
	"day" date NOT NULL,
	"players" integer NOT NULL,
	"bets" integer NOT NULL,
	CONSTRAINT "market_days_org_id_market_group_day_pk" PRIMARY KEY("org_id","market_group","day")
);
--> statement-breakpoint
CREATE TABLE "player_baselines" (
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"as_of" date NOT NULL,
	"window_from" date NOT NULL,
	"window_to" date NOT NULL,
	"bet_days" integer NOT NULL,
	"bet_count" integer NOT NULL,
	"usual_gap_days" double precision,
	"median_stake_cents" bigint,
	"dep_count" integer NOT NULL,
	"dep_days" integer NOT NULL,
	"dep_cents" bigint NOT NULL,
	"usual_deposit_cents" bigint,
	"products" jsonb NOT NULL,
	"hours" jsonb NOT NULL,
	"markets" jsonb NOT NULL,
	CONSTRAINT "player_baselines_org_id_player_code_as_of_pk" PRIMARY KEY("org_id","player_code","as_of")
);
--> statement-breakpoint
CREATE TABLE "player_days" (
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"day" date NOT NULL,
	"dep_count" integer NOT NULL,
	"dep_cents" bigint NOT NULL,
	"dep_failed_count" integer NOT NULL,
	"dep_by_method" jsonb NOT NULL,
	"bet_count" integer NOT NULL,
	"stake_cents" bigint NOT NULL,
	"payout_cents" bigint NOT NULL,
	"bets_by_product" jsonb NOT NULL,
	"bets_by_band" jsonb NOT NULL,
	"bets_by_market" jsonb NOT NULL,
	"settled_payout_cents" bigint NOT NULL,
	"wd_requested_count" integer NOT NULL,
	"wd_requested_cents" bigint NOT NULL,
	"wd_paid_count" integer NOT NULL,
	"wd_paid_cents" bigint NOT NULL,
	"wd_cancelled_count" integer NOT NULL,
	"wd_returned_cents" bigint NOT NULL,
	"bonus_count" integer NOT NULL,
	"bonus_cents" bigint NOT NULL,
	"limit_changes" integer NOT NULL,
	"deposit_limit_raises" integer NOT NULL,
	"net_cents" bigint NOT NULL,
	"balance_est_cents" bigint NOT NULL,
	CONSTRAINT "player_days_org_id_player_code_day_pk" PRIMARY KEY("org_id","player_code","day")
);
--> statement-breakpoint
CREATE TABLE "player_facts" (
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"first_active_day" date NOT NULL,
	"last_active_day" date,
	"last_bet_day" date,
	"last_deposit_day" date,
	"products" text[] NOT NULL,
	"balance_est_cents" bigint NOT NULL,
	CONSTRAINT "player_facts_org_id_player_code_pk" PRIMARY KEY("org_id","player_code")
);
--> statement-breakpoint
CREATE TABLE "rollup_dirty" (
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"day" date,
	CONSTRAINT "rollup_dirty_key" UNIQUE NULLS NOT DISTINCT("org_id","player_code","day")
);
--> statement-breakpoint
ALTER TABLE "market_days" ADD CONSTRAINT "market_days_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_baselines" ADD CONSTRAINT "player_baselines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_days" ADD CONSTRAINT "player_days_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_facts" ADD CONSTRAINT "player_facts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rollup_dirty" ADD CONSTRAINT "rollup_dirty_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "player_days_day_idx" ON "player_days" USING btree ("org_id","day");--> statement-breakpoint
CREATE INDEX "player_facts_last_active_idx" ON "player_facts" USING btree ("org_id","last_active_day");