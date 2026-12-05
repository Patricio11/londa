CREATE TABLE "mapping_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform_name" text NOT NULL,
	"platform_key" text NOT NULL,
	"kind" text NOT NULL,
	"mapping" jsonb NOT NULL,
	"reading" jsonb,
	"note" text,
	"kept_at" timestamp with time zone NOT NULL,
	"kept_by_label" text NOT NULL,
	CONSTRAINT "mapping_templates_platform_kind" UNIQUE("platform_key","kind")
);
--> statement-breakpoint
CREATE TABLE "message_wordings" (
	"language_id" text PRIMARY KEY NOT NULL,
	"wording" jsonb NOT NULL,
	"reviewer" text,
	"reviewed_on" date,
	"in_use" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_label" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pilot_figures" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"figures" jsonb NOT NULL,
	"counted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pilot_records" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"dpa_signed_on" date,
	"dpa_signed_by" text,
	"dpa_for_londa" text,
	"dpa_kept_at" text,
	"board_asks" text,
	"hours_saved" text,
	"would_pay" text,
	"decision" text,
	"decision_note" text,
	"decision_on" date,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_label" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verdicts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"week_id" text NOT NULL,
	"player_code" text NOT NULL,
	"signal_id" text NOT NULL,
	"verdict" text NOT NULL,
	"note" text,
	"rule_set_version" integer NOT NULL,
	"by_member_id" uuid NOT NULL,
	"by_label" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "kept_days" integer DEFAULT 14 NOT NULL;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "kept_agreed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "kept_agreed_by" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "kept_note" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "source_platform" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "source_named_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "source_named_by" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "no_contact_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "no_contact_confirmed_by" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "no_contact_note" text;--> statement-breakpoint
ALTER TABLE "pilot_figures" ADD CONSTRAINT "pilot_figures_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pilot_records" ADD CONSTRAINT "pilot_records_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_by_member_id_org_members_id_fk" FOREIGN KEY ("by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "verdicts_flag_idx" ON "verdicts" USING btree ("org_id","week_id","player_code","signal_id","at");--> statement-breakpoint

-- Phase 13: the pilot's tools. What the tables above may hold is decided here, by the database.

-- A verdict on a Protect flag is the operator's alone, like the actions beside it. A read-only
-- operator records none.
SELECT londa_protect('verdicts', 'operator');--> statement-breakpoint
ALTER TABLE verdicts ADD CONSTRAINT verdicts_known CHECK (verdict IN ('right', 'noise', 'unsure'));--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON verdicts FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint

-- What was agreed with a pilot operator and what it answered: the platform owner writes, the
-- operator reads its own (they are its own answers).
ALTER TABLE pilot_records ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE pilot_records FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY londa_operator ON pilot_records FOR SELECT USING (org_id = (select londa_org()));--> statement-breakpoint
CREATE POLICY londa_platform ON pilot_records USING ((select londa_platform())) WITH CHECK ((select londa_platform()));--> statement-breakpoint
ALTER TABLE pilot_records ADD CONSTRAINT pilot_decision_known CHECK (decision IS NULL OR decision IN ('yes', 'no'));--> statement-breakpoint

-- The pilot's counts: worked out in the operator's own scope, read by the platform owner.
SELECT londa_protect('pilot_figures', 'platform');--> statement-breakpoint

-- Mapping templates and message wording belong to no operator. Anyone may read them (a new
-- operator's first file starts from a template; a draft is shown in a reviewed language). Only
-- the platform owner writes them.
CREATE TRIGGER londa_owner_writes BEFORE INSERT OR UPDATE OR DELETE ON mapping_templates FOR EACH ROW EXECUTE FUNCTION londa_owner_writes();--> statement-breakpoint
CREATE TRIGGER londa_owner_writes BEFORE INSERT OR UPDATE OR DELETE ON message_wordings FOR EACH ROW EXECUTE FUNCTION londa_owner_writes();--> statement-breakpoint
ALTER TABLE message_wordings ADD CONSTRAINT wording_in_use_is_reviewed CHECK (NOT in_use OR (reviewer IS NOT NULL AND reviewed_on IS NOT NULL));--> statement-breakpoint
REVOKE TRUNCATE ON verdicts, pilot_records, pilot_figures, mapping_templates, message_wordings FROM londa_app;--> statement-breakpoint

-- What "kept" means is agreed between 7 and 60 days.
ALTER TABLE orgs ADD CONSTRAINT orgs_kept_days_range CHECK (kept_days BETWEEN 7 AND 60);--> statement-breakpoint

-- An operator may now also say where its files come from and confirm they hold no personal
-- contact detail. Everything else about its registration, and what "kept" means, stays the
-- platform owner's.
CREATE OR REPLACE FUNCTION londa_orgs_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE own text[] := ARRAY['ai_filters_on', 'promo_products', 'pruned_before', 'source_platform', 'source_named_at', 'source_named_by',
  'no_contact_confirmed_at', 'no_contact_confirmed_by', 'no_contact_note'];
BEGIN
  -- The owner of the database (migrations, a local reset) is not held by this.
  IF current_user <> 'londa_app' OR londa_platform() THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - own) IS DISTINCT FROM (to_jsonb(OLD) - own) THEN
    RAISE EXCEPTION 'Only the platform owner changes an operator''s registration.' USING ERRCODE = '42501';
  END IF;
  -- The demo's platform owner sits inside the sample operator and grants there, on generated data.
  IF NOT OLD.is_sample AND (NEW.promo_products -> 'granted') IS DISTINCT FROM (OLD.promo_products -> 'granted') THEN
    RAISE EXCEPTION 'Only the platform owner grants a product.' USING ERRCODE = '42501';
  END IF;
  IF NEW.pruned_before IS DISTINCT FROM OLD.pruned_before AND (NEW.pruned_before IS NULL OR NEW.pruned_before < OLD.pruned_before) THEN
    RAISE EXCEPTION 'The pruned day only moves forward.' USING ERRCODE = '42501';
  END IF;
  -- A confirmation that was given is not taken back from the operator's side: it is given again.
  IF OLD.no_contact_confirmed_at IS NOT NULL AND NEW.no_contact_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'A confirmation is not removed. Confirm again instead.' USING ERRCODE = '42501';
  END IF;
  IF londa_is_read_only(NEW.id) AND (NEW.source_platform, NEW.no_contact_confirmed_at) IS DISTINCT FROM (OLD.source_platform, OLD.no_contact_confirmed_at) THEN
    RAISE EXCEPTION 'This operator is read-only. Nothing new is taken in, recorded or sent out.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
