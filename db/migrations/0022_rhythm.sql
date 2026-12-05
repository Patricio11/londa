CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"hint" text NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_label" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"asked" bigint DEFAULT 0 NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_label" text,
	CONSTRAINT "api_keys_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
CREATE TABLE "audit_anchors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"day" date NOT NULL,
	"entries" integer NOT NULL,
	"seal" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_anchors_org_day" UNIQUE("org_id","day")
);
--> statement-breakpoint
CREATE TABLE "rhythm" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"weekly_on" boolean DEFAULT true NOT NULL,
	"weekly_at" text DEFAULT '07:00' NOT NULL,
	"weekly_sent_week" text,
	"pack_checked_month" text,
	"pack_reminded_week" text,
	"changed_at" timestamp with time zone,
	"changed_by_label" text
);
--> statement-breakpoint
ALTER TABLE "packs" ALTER COLUMN "generated_by_member_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_anchors" ADD CONSTRAINT "audit_anchors_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rhythm" ADD CONSTRAINT "rhythm_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_keys_org_idx" ON "api_keys" USING btree ("org_id");--> statement-breakpoint

-- The weekly rhythm, the keys an operator's systems ask with, and the daily seals: the operator's own.
SELECT londa_protect('rhythm', 'operator');--> statement-breakpoint
SELECT londa_protect('api_keys', 'operator');--> statement-breakpoint
SELECT londa_protect('audit_anchors', 'operator');--> statement-breakpoint
-- A day's seal is written once. The product can never change or remove one, whoever asks.
CREATE FUNCTION londa_anchor_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user = 'londa_app' THEN
    RAISE EXCEPTION 'A day''s audit seal is written once and never changed.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;--> statement-breakpoint
CREATE TRIGGER londa_anchor_guard BEFORE UPDATE OR DELETE ON audit_anchors FOR EACH ROW EXECUTE FUNCTION londa_anchor_guard();--> statement-breakpoint
-- A key is made and revoked, never edited: what it is called and its hash stay as they were made.
CREATE FUNCTION londa_api_key_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'londa_app' THEN RETURN NEW; END IF;
  IF (NEW.id, NEW.org_id, NEW.name, NEW.hint, NEW.hash, NEW.created_at, NEW.created_by_label)
     IS DISTINCT FROM (OLD.id, OLD.org_id, OLD.name, OLD.hint, OLD.hash, OLD.created_at, OLD.created_by_label) THEN
    RAISE EXCEPTION 'A key is made and revoked, never changed.' USING ERRCODE = '42501';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'A revoked key stays revoked.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER londa_api_key_guard BEFORE UPDATE ON api_keys FOR EACH ROW EXECUTE FUNCTION londa_api_key_guard();
