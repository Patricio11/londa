CREATE TABLE "bets" (
	"org_id" uuid NOT NULL,
	"bet_id" text NOT NULL,
	"player_code" text NOT NULL,
	"placed_at" timestamp with time zone NOT NULL,
	"product" text NOT NULL,
	"market_group" text NOT NULL,
	"stake_cents" bigint NOT NULL,
	"payout_cents" bigint NOT NULL,
	"settled_at" timestamp with time zone,
	"funded_by_bonus" boolean NOT NULL,
	"import_id" uuid NOT NULL,
	CONSTRAINT "bets_org_id_bet_id_pk" PRIMARY KEY("org_id","bet_id")
);
--> statement-breakpoint
CREATE TABLE "bonuses" (
	"org_id" uuid NOT NULL,
	"bonus_id" text NOT NULL,
	"player_code" text NOT NULL,
	"granted_at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"wagering_met_at" timestamp with time zone,
	"import_id" uuid NOT NULL,
	CONSTRAINT "bonuses_org_id_bonus_id_pk" PRIMARY KEY("org_id","bonus_id")
);
--> statement-breakpoint
CREATE TABLE "deposits" (
	"org_id" uuid NOT NULL,
	"deposit_id" text NOT NULL,
	"player_code" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"amount_cents" bigint NOT NULL,
	"method" text NOT NULL,
	"status" text NOT NULL,
	"import_id" uuid NOT NULL,
	CONSTRAINT "deposits_org_id_deposit_id_pk" PRIMARY KEY("org_id","deposit_id")
);
--> statement-breakpoint
CREATE TABLE "import_mappings" (
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"mapping" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "import_mappings_org_id_kind_pk" PRIMARY KEY("org_id","kind")
);
--> statement-breakpoint
CREATE TABLE "import_rejects" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"import_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"reason" text NOT NULL,
	"raw" jsonb
);
--> statement-breakpoint
CREATE TABLE "limit_changes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"kind" text NOT NULL,
	"old_value" bigint,
	"new_value" bigint,
	"import_id" uuid NOT NULL,
	CONSTRAINT "limit_changes_natural_key" UNIQUE("org_id","player_code","at","kind")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"org_id" uuid NOT NULL,
	"player_code" text NOT NULL,
	"registered_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"marketing_opt_in" boolean NOT NULL,
	"opt_in_channel" text NOT NULL,
	"opt_in_at" timestamp with time zone,
	"self_excluded" boolean NOT NULL,
	"exclusion_requested_at" timestamp with time zone,
	"exclusion_applied_at" timestamp with time zone,
	"exclusion_ends_at" timestamp with time zone,
	"break_until" timestamp with time zone,
	"deposit_limit_daily_cents" bigint,
	"deposit_limit_monthly_cents" bigint,
	"first_import_id" uuid NOT NULL,
	"last_import_id" uuid NOT NULL,
	CONSTRAINT "players_org_id_player_code_pk" PRIMARY KEY("org_id","player_code")
);
--> statement-breakpoint
CREATE TABLE "withdrawals" (
	"org_id" uuid NOT NULL,
	"withdrawal_id" text NOT NULL,
	"player_code" text NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"amount_cents" bigint NOT NULL,
	"status" text NOT NULL,
	"completed_at" timestamp with time zone,
	"import_id" uuid NOT NULL,
	CONSTRAINT "withdrawals_org_id_withdrawal_id_pk" PRIMARY KEY("org_id","withdrawal_id")
);
--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "rows_added" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "rows_updated" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "headers" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "mapping" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "check_result" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "refusal" text;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "staged_path" text;--> statement-breakpoint
ALTER TABLE "bets" ADD CONSTRAINT "bets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bets" ADD CONSTRAINT "bets_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bonuses" ADD CONSTRAINT "bonuses_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bonuses" ADD CONSTRAINT "bonuses_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deposits" ADD CONSTRAINT "deposits_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_mappings" ADD CONSTRAINT "import_mappings_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rejects" ADD CONSTRAINT "import_rejects_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rejects" ADD CONSTRAINT "import_rejects_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "limit_changes" ADD CONSTRAINT "limit_changes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "limit_changes" ADD CONSTRAINT "limit_changes_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_first_import_id_imports_id_fk" FOREIGN KEY ("first_import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_last_import_id_imports_id_fk" FOREIGN KEY ("last_import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bets_player_at_idx" ON "bets" USING btree ("org_id","player_code","placed_at");--> statement-breakpoint
CREATE INDEX "bonuses_player_at_idx" ON "bonuses" USING btree ("org_id","player_code","granted_at");--> statement-breakpoint
CREATE INDEX "deposits_player_at_idx" ON "deposits" USING btree ("org_id","player_code","at");--> statement-breakpoint
CREATE INDEX "import_rejects_import_idx" ON "import_rejects" USING btree ("org_id","import_id");--> statement-breakpoint
CREATE INDEX "withdrawals_player_at_idx" ON "withdrawals" USING btree ("org_id","player_code","requested_at");