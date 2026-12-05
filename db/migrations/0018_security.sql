CREATE TABLE "breach_steps" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"breach_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"note" text NOT NULL,
	"done_at" timestamp with time zone NOT NULL,
	"by_member_id" uuid NOT NULL,
	"by_label" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "breaches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" text NOT NULL,
	"title" text NOT NULL,
	"what" text NOT NULL,
	"data_kinds" text NOT NULL,
	"found_at" timestamp with time zone NOT NULL,
	"found_how" text NOT NULL,
	"operators" jsonb NOT NULL,
	"people" text NOT NULL,
	"status" text NOT NULL,
	"recorded_by_member_id" uuid NOT NULL,
	"recorded_by_label" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "breaches_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "exits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"status" text NOT NULL,
	"reason" text NOT NULL,
	"asked_by_member_id" uuid NOT NULL,
	"asked_by_label" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"export_file" text,
	"export_bytes" bigint,
	"export_hash" text,
	"export_files" jsonb,
	"export_removed_at" timestamp with time zone,
	"export_removed_by" text,
	"removed" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"kept" jsonb,
	"certificate_html" text,
	"certificate_hash" text,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "retention_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"months" integer NOT NULL,
	"cutoff" date NOT NULL,
	"counts" jsonb NOT NULL,
	"total" bigint NOT NULL,
	"status" text NOT NULL,
	"made_at" timestamp with time zone NOT NULL,
	"made_by" text NOT NULL,
	"decided_by_member_id" uuid,
	"decided_by_label" text,
	"decided_at" timestamp with time zone,
	"note" text,
	"removed" jsonb,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "upload_attempts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"member_id" uuid,
	"ok" boolean NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "retention_months" integer;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "retention_note" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "retention_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "retention_set_by" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "pruned_before" date;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "closed_by" text;--> statement-breakpoint
ALTER TABLE "breach_steps" ADD CONSTRAINT "breach_steps_breach_id_breaches_id_fk" FOREIGN KEY ("breach_id") REFERENCES "public"."breaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "breach_steps" ADD CONSTRAINT "breach_steps_by_member_id_org_members_id_fk" FOREIGN KEY ("by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "breaches" ADD CONSTRAINT "breaches_recorded_by_member_id_org_members_id_fk" FOREIGN KEY ("recorded_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exits" ADD CONSTRAINT "exits_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exits" ADD CONSTRAINT "exits_asked_by_member_id_org_members_id_fk" FOREIGN KEY ("asked_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_reports" ADD CONSTRAINT "retention_reports_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retention_reports" ADD CONSTRAINT "retention_reports_decided_by_member_id_org_members_id_fk" FOREIGN KEY ("decided_by_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_attempts" ADD CONSTRAINT "upload_attempts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "breach_steps_breach_idx" ON "breach_steps" USING btree ("breach_id","id");--> statement-breakpoint
CREATE INDEX "exits_org_idx" ON "exits" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "retention_reports_org_idx" ON "retention_reports" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "upload_attempts_org_idx" ON "upload_attempts" USING btree ("org_id","at");--> statement-breakpoint

-- Phase 12. The new tables go behind the same rule as every other (migration 0015).
SELECT londa_protect('upload_attempts', 'operator');--> statement-breakpoint
-- The platform owner sees that a report is waiting and what an exit removed: counts, never a player.
SELECT londa_protect('retention_reports', 'platform');--> statement-breakpoint
SELECT londa_protect('exits', 'platform');--> statement-breakpoint

-- The breach register belongs to no operator. Only the platform owner reaches it, and the database
-- checks that it is one (londa_platform), as it does everywhere else.
CREATE FUNCTION londa_protect_platform_only(tbl regclass) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
  EXECUTE format('DROP POLICY IF EXISTS londa_platform ON %s', tbl);
  EXECUTE format('CREATE POLICY londa_platform ON %s USING ((select londa_platform())) WITH CHECK ((select londa_platform()))', tbl);
END $$;--> statement-breakpoint
SELECT londa_protect_platform_only('breaches');--> statement-breakpoint
SELECT londa_protect_platform_only('breach_steps');--> statement-breakpoint
-- What was done about a breach is only ever added to.
REVOKE UPDATE, DELETE, TRUNCATE ON breach_steps FROM londa_app;--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON breaches FROM londa_app;--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON exits FROM londa_app;--> statement-breakpoint

-- An operator's own row in the registry. Until now the operator could change any of it at the
-- database, and only the screens held it back. From here it may change three things: its
-- assistant switch, which granted products it promotes, and how far its raw rows have been pruned.
-- Its name, licence, status, retention period and what it has been granted are the platform owner's.
CREATE FUNCTION londa_orgs_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- The owner of the database (migrations, a local reset) is not held by this.
  IF current_user <> 'londa_app' OR londa_platform() THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - 'ai_filters_on' - 'promo_products' - 'pruned_before') IS DISTINCT FROM (to_jsonb(OLD) - 'ai_filters_on' - 'promo_products' - 'pruned_before') THEN
    RAISE EXCEPTION 'Only the platform owner changes an operator''s registration.' USING ERRCODE = '42501';
  END IF;
  -- The demo's platform owner sits inside the sample operator and grants there, on generated data.
  IF NOT OLD.is_sample AND (NEW.promo_products -> 'granted') IS DISTINCT FROM (OLD.promo_products -> 'granted') THEN
    RAISE EXCEPTION 'Only the platform owner grants a product.' USING ERRCODE = '42501';
  END IF;
  IF NEW.pruned_before IS DISTINCT FROM OLD.pruned_before AND (NEW.pruned_before IS NULL OR NEW.pruned_before < OLD.pruned_before) THEN
    RAISE EXCEPTION 'The pruned day only moves forward.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER orgs_guard BEFORE UPDATE ON orgs FOR EACH ROW EXECUTE FUNCTION londa_orgs_guard();--> statement-breakpoint
-- Nor may an operator make or remove an operator: that was already so by policy for other
-- operators' rows, and is now so for its own.
CREATE FUNCTION londa_orgs_guard_rows() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'londa_app' OR londa_platform() THEN RETURN coalesce(NEW, OLD); END IF;
  RAISE EXCEPTION 'Only the platform owner adds or removes an operator.' USING ERRCODE = '42501';
END $$;--> statement-breakpoint
CREATE TRIGGER orgs_guard_rows BEFORE INSERT OR DELETE ON orgs FOR EACH ROW EXECUTE FUNCTION londa_orgs_guard_rows();
