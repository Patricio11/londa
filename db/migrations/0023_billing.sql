CREATE TABLE "billing" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"stage" text NOT NULL,
	"pilot_started_at" timestamp with time zone,
	"pilot_ends_at" timestamp with time zone,
	"pilot_reminded" integer,
	"plan_id" uuid,
	"monthly_cents" bigint,
	"discount_percent" integer,
	"discount_until" text,
	"setup_fee_cents" bigint,
	"paying_since" timestamp with time zone,
	"read_only_at" timestamp with time zone,
	"read_only_reason" text,
	"stage_before" text,
	"buyer" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"changed_by_label" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"number" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"period" text,
	"lines" jsonb NOT NULL,
	"subtotal_cents" bigint NOT NULL,
	"vat_bp" integer NOT NULL,
	"vat_cents" bigint NOT NULL,
	"total_cents" bigint NOT NULL,
	"seller" jsonb,
	"buyer" jsonb,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_label" text NOT NULL,
	"issued_at" timestamp with time zone,
	"issued_by_label" text,
	"due_day" date,
	"paid_day" date,
	"paid_note" text,
	"paid_by_label" text,
	"void_at" timestamp with time zone,
	"void_reason" text,
	CONSTRAINT "invoices_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"min_players" integer NOT NULL,
	"max_players" integer,
	"monthly_cents" bigint NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_label" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_config" (
	"id" text PRIMARY KEY NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pilot_days" integer DEFAULT 60 NOT NULL,
	"terms_days" integer,
	"vat_bp" integer DEFAULT 1500 NOT NULL,
	"plans_shown" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by_label" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_months" (
	"org_id" uuid NOT NULL,
	"month" text NOT NULL,
	"active_players" integer NOT NULL,
	"counted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "usage_months_org_id_month_pk" PRIMARY KEY("org_id","month")
);
--> statement-breakpoint
ALTER TABLE "billing" ADD CONSTRAINT "billing_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing" ADD CONSTRAINT "billing_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_months" ADD CONSTRAINT "usage_months_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoices_org_idx" ON "invoices" USING btree ("org_id");--> statement-breakpoint

-- Phase 15: plans and billing. What the tables above may hold is decided here, by the database.

-- Invoice numbers come from one sequence, so no two invoices share a number and none is reused.
CREATE SEQUENCE invoice_numbers START 1;--> statement-breakpoint
GRANT USAGE ON SEQUENCE invoice_numbers TO londa_app;--> statement-breakpoint

-- Londa's own details and the plans belong to no operator. Anyone may read them (an invoice shows
-- the bank details; a shown plan shows its price). Only the platform owner writes them.
CREATE FUNCTION londa_owner_writes() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user = 'londa_app' AND NOT londa_platform() THEN
    RAISE EXCEPTION 'Only the platform owner changes this.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER londa_owner_writes BEFORE INSERT OR UPDATE OR DELETE ON platform_config FOR EACH ROW EXECUTE FUNCTION londa_owner_writes();--> statement-breakpoint
CREATE TRIGGER londa_owner_writes BEFORE INSERT OR UPDATE OR DELETE ON plans FOR EACH ROW EXECUTE FUNCTION londa_owner_writes();--> statement-breakpoint
REVOKE TRUNCATE ON platform_config, plans, billing, invoices, usage_months FROM londa_app;--> statement-breakpoint

-- Where an operator stands: the operator reads its own row, the platform owner writes, and it is
-- read while working out who is asking (so a read-only operator is known at the door). The last
-- policy is for the database's own functions below, which run as the owner of the tables: the
-- product's role can never be that.
ALTER TABLE billing ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE billing FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY londa_operator ON billing FOR SELECT USING (org_id = (select londa_org()));--> statement-breakpoint
CREATE POLICY londa_platform ON billing USING ((select londa_platform())) WITH CHECK ((select londa_platform()));--> statement-breakpoint
CREATE POLICY londa_gate ON billing FOR SELECT USING ((select londa_gate()));--> statement-breakpoint
CREATE POLICY londa_inside ON billing USING (current_user <> 'londa_app') WITH CHECK (current_user <> 'londa_app');--> statement-breakpoint
ALTER TABLE billing ADD CONSTRAINT billing_stage_known CHECK (stage IN ('pilot', 'paying', 'read_only'));--> statement-breakpoint
ALTER TABLE billing ADD CONSTRAINT billing_pilot_has_end CHECK (stage <> 'pilot' OR pilot_ends_at IS NOT NULL);--> statement-breakpoint
ALTER TABLE billing ADD CONSTRAINT billing_paying_has_price CHECK (stage <> 'paying' OR monthly_cents IS NOT NULL);--> statement-breakpoint

-- An invoice: the operator reads its own once it is issued, never a draft. The platform owner writes.
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE invoices FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY londa_operator ON invoices FOR SELECT USING (org_id = (select londa_org()) AND status <> 'draft');--> statement-breakpoint
CREATE POLICY londa_platform ON invoices USING ((select londa_platform())) WITH CHECK ((select londa_platform()));--> statement-breakpoint
ALTER TABLE invoices ADD CONSTRAINT invoices_status_known CHECK (status IN ('draft', 'issued', 'paid', 'void'));--> statement-breakpoint
ALTER TABLE invoices ADD CONSTRAINT invoices_issued_is_whole CHECK (status = 'draft' OR (number IS NOT NULL AND seller IS NOT NULL AND buyer IS NOT NULL AND issued_at IS NOT NULL AND due_day IS NOT NULL));--> statement-breakpoint
ALTER TABLE invoices ADD CONSTRAINT invoices_sums_add_up CHECK (total_cents = subtotal_cents + vat_cents);--> statement-breakpoint

-- Once issued, an invoice says what it said. Only whether it is paid or void may be written on it,
-- and a void invoice stays void. Only a draft is ever removed.
CREATE FUNCTION londa_invoice_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'londa_app' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'An issued invoice is never removed.' USING ERRCODE = '42501'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'issued') THEN RAISE EXCEPTION 'A draft is issued before it is paid or void.' USING ERRCODE = '42501'; END IF;
    IF (NEW.id, NEW.org_id) IS DISTINCT FROM (OLD.id, OLD.org_id) THEN RAISE EXCEPTION 'An invoice stays with its operator.' USING ERRCODE = '42501'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.org_id, NEW.number, NEW.period, NEW.lines, NEW.subtotal_cents, NEW.vat_bp, NEW.vat_cents, NEW.total_cents, NEW.seller, NEW.buyer,
      NEW.created_at, NEW.created_by_label, NEW.issued_at, NEW.issued_by_label, NEW.due_day)
     IS DISTINCT FROM
     (OLD.id, OLD.org_id, OLD.number, OLD.period, OLD.lines, OLD.subtotal_cents, OLD.vat_bp, OLD.vat_cents, OLD.total_cents, OLD.seller, OLD.buyer,
      OLD.created_at, OLD.created_by_label, OLD.issued_at, OLD.issued_by_label, OLD.due_day) THEN
    RAISE EXCEPTION 'An issued invoice is not changed. Make it void and draw up another.' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'void' THEN RAISE EXCEPTION 'A void invoice stays void.' USING ERRCODE = '42501'; END IF;
  IF NEW.status = 'draft' THEN RAISE EXCEPTION 'An issued invoice does not become a draft again.' USING ERRCODE = '42501'; END IF;
  IF OLD.status = 'paid' AND NEW.status = 'void' THEN RAISE EXCEPTION 'A paid invoice is not made void.' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER londa_invoice_guard BEFORE UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION londa_invoice_guard();--> statement-breakpoint

-- The count of active players: worked out in the operator's own scope, read by the platform owner.
SELECT londa_protect('usage_months', 'platform');--> statement-breakpoint

-- The one change to an operator's standing made without the platform owner: a pilot whose last
-- moment has passed becomes read-only. This function can do that and nothing else, so the product
-- has no other way to change a standing outside the owner's hands.
CREATE FUNCTION londa_pilot_end(org uuid, at_time timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE done integer;
BEGIN
  UPDATE billing SET stage = 'read_only', stage_before = 'pilot', read_only_at = at_time,
    read_only_reason = 'The pilot has ended. To carry on, speak to Londa.', changed_at = at_time, changed_by_label = 'Londa'
  WHERE org_id = org AND stage = 'pilot' AND pilot_ends_at <= at_time;
  GET DIAGNOSTICS done = ROW_COUNT;
  RETURN done > 0;
END $$;--> statement-breakpoint
-- A reminder that a pilot is about to end is written once at each mark (14, 7, 1 days). True for the one caller who may write it.
CREATE FUNCTION londa_pilot_reminded(org uuid, days integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE done integer;
BEGIN
  UPDATE billing SET pilot_reminded = days WHERE org_id = org AND stage = 'pilot' AND (pilot_reminded IS NULL OR pilot_reminded > days);
  GET DIAGNOSTICS done = ROW_COUNT;
  RETURN done > 0;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION londa_pilot_end(uuid, timestamptz) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION londa_pilot_reminded(uuid, integer) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION londa_pilot_end(uuid, timestamptz) TO londa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION londa_pilot_reminded(uuid, integer) TO londa_app;--> statement-breakpoint

-- Read-only (the end of a pilot, or the platform owner's decision). The screens hold back what a
-- read-only operator may not do. This is what holds when a screen forgets: the database refuses
-- anything new coming in or going out. Reading, downloading, the audit log, signing a pack that
-- is there, and the lock's answer to an outside system all carry on. Nothing is deleted by this.
-- What the platform owner grants (a week reopened) is not held.
CREATE FUNCTION londa_is_read_only(org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (select 1 from billing where org_id = org and stage = 'read_only')
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION londa_is_read_only(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION londa_is_read_only(uuid) TO londa_app;--> statement-breakpoint
CREATE FUNCTION londa_read_only_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'londa_app' THEN RETURN NEW; END IF;
  IF londa_is_read_only(NEW.org_id) AND NOT londa_platform() THEN
    RAISE EXCEPTION 'This operator is read-only. Nothing new is taken in, recorded or sent out.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
-- Nothing new comes in: no file, no scoring run, no key. (A connector is the platform owner's to set up already.)
CREATE TRIGGER londa_read_only BEFORE INSERT ON imports FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT ON runs FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT ON connector_files FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT ON api_keys FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
-- Nothing goes out: no promo list built or exported, no send recorded.
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON promo_lists FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT ON sends FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
-- No work is recorded, and no rule changes.
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON actions FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON contacts FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON assignments FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON locks FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint
CREATE TRIGGER londa_read_only BEFORE INSERT OR UPDATE ON rule_sets FOR EACH ROW EXECUTE FUNCTION londa_read_only_guard();--> statement-breakpoint

-- The plans the roadmap started from, as drafts: nobody is shown a draft and none goes on an
-- invoice until the platform owner has read it, set the price and made it live.
INSERT INTO plans (name, min_players, max_players, monthly_cents, status, updated_at, updated_by_label) VALUES
  ('Starter', 0, 20000, 1500000, 'draft', now(), 'Londa (the roadmap''s starting figures)'),
  ('Standard', 20000, 75000, 2800000, 'draft', now(), 'Londa (the roadmap''s starting figures)'),
  ('Large', 75000, NULL, 4500000, 'draft', now(), 'Londa (the roadmap''s starting figures)');
