CREATE TABLE "sends" (
	"org_id" uuid NOT NULL,
	"send_id" text NOT NULL,
	"player_code" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"channel" text NOT NULL,
	"campaign" text NOT NULL,
	"purpose" text,
	"import_id" uuid NOT NULL,
	CONSTRAINT "sends_org_id_send_id_pk" PRIMARY KEY("org_id","send_id")
);
--> statement-breakpoint
ALTER TABLE "sends" ADD CONSTRAINT "sends_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sends" ADD CONSTRAINT "sends_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sends_player_idx" ON "sends" USING btree ("org_id","player_code","sent_at");--> statement-breakpoint
CREATE INDEX "sends_at_idx" ON "sends" USING btree ("org_id","sent_at");