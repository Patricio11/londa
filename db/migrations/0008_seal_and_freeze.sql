ALTER TABLE "audit_log" ADD COLUMN "prev_hash" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "packs" ADD COLUMN "audit_entries" integer;--> statement-breakpoint
ALTER TABLE "packs" ADD COLUMN "audit_seal" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "first_scored_at" timestamp with time zone;--> statement-breakpoint
UPDATE "runs" SET "first_scored_at" = "ran_at";--> statement-breakpoint
ALTER TABLE "runs" ALTER COLUMN "first_scored_at" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "audit_log_subject_idx" ON "audit_log" USING btree ("org_id","subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "audit_log_org_id_idx" ON "audit_log" USING btree ("org_id","id");--> statement-breakpoint
-- The seal of one entry: the SHA-256 of the seal before it and the entry's own fields, as one JSON array.
CREATE FUNCTION audit_seal(prev text, org uuid, actor uuid, actor_label text, action text, subject_type text, subject_id text, reason text, meta jsonb, at timestamptz)
RETURNS text LANGUAGE sql STABLE AS $$
  select encode(sha256(convert_to(jsonb_build_array(
    coalesce(prev, ''), org, actor, actor_label, action, subject_type, subject_id, reason, meta,
    to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  )::text, 'UTF8')), 'hex')
$$;--> statement-breakpoint
-- Every entry is sealed by the database as it is written, whoever writes it. One writer at a time for an
-- operator, and the number is taken after the wait, so the order of the numbers is the order of the chain.
CREATE FUNCTION audit_log_seal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  perform pg_advisory_xact_lock(hashtext('londa.audit.' || new.org_id::text));
  new.id := nextval('audit_log_id_seq');
  new.prev_hash := (select hash from audit_log where org_id = new.org_id order by id desc limit 1);
  new.hash := audit_seal(new.prev_hash, new.org_id, new.actor_member_id, new.actor_label, new.action, new.subject_type, new.subject_id, new.reason, new.meta, new.at);
  return new;
END $$;--> statement-breakpoint
-- Entries written before the seal existed are sealed once, in order.
DO $$
DECLARE r record; prev text; org uuid := null;
BEGIN
  FOR r IN select * from audit_log order by org_id, id LOOP
    IF org is distinct from r.org_id THEN prev := null; org := r.org_id; END IF;
    update audit_log set prev_hash = prev,
      hash = audit_seal(prev, r.org_id, r.actor_member_id, r.actor_label, r.action, r.subject_type, r.subject_id, r.reason, r.meta, r.at)
      where id = r.id returning hash into prev;
  END LOOP;
END $$;--> statement-breakpoint
CREATE TRIGGER audit_log_seal BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_seal();--> statement-breakpoint
-- The log is only ever added to. The database refuses a change or a removal, whatever asks.
CREATE FUNCTION audit_log_keep() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  raise exception 'The audit log is only ever added to. An entry cannot be changed or removed.';
END $$;--> statement-breakpoint
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_keep();--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_keep();
