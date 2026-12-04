CREATE TABLE "game_sessions" (
	"org_id" uuid NOT NULL,
	"session_id" text NOT NULL,
	"player_code" text NOT NULL,
	"game_id" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"rounds" integer NOT NULL,
	"staked_cents" bigint NOT NULL,
	"won_cents" bigint NOT NULL,
	"bonus_staked_cents" bigint,
	"max_stake_cents" bigint,
	"product" text,
	"import_id" uuid NOT NULL,
	CONSTRAINT "game_sessions_org_id_session_id_pk" PRIMARY KEY("org_id","session_id")
);
--> statement-breakpoint
CREATE TABLE "games" (
	"org_id" uuid NOT NULL,
	"game_id" text NOT NULL,
	"game_name" text NOT NULL,
	"product" text NOT NULL,
	"provider" text,
	"import_id" uuid NOT NULL,
	CONSTRAINT "games_org_id_game_id_pk" PRIMARY KEY("org_id","game_id")
);
--> statement-breakpoint
ALTER TABLE "bets" ADD COLUMN "game_id" text;--> statement-breakpoint
ALTER TABLE "player_baselines" ADD COLUMN "median_stake_by_product" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "player_days" ADD COLUMN "session_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_days" ADD COLUMN "rounds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_days" ADD COLUMN "play_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_days" ADD COLUMN "night_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_sessions_player_at_idx" ON "game_sessions" USING btree ("org_id","player_code","started_at");