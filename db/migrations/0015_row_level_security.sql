-- Phase 11: isolation by the database (Rule 10). Until now an operator's rows were kept apart by
-- every query naming org_id. From here the database refuses a row of another operator whatever the
-- query says, because the product connects as a role that cannot step around the policies.
--
-- Three settings, each set for one transaction only (db/context.ts):
--   app.org_id    the operator whose work this is
--   app.platform  the id of the platform owner's membership, when Londa's own side is working
--   app.gate      'on' while working out who is asking, before any operator is known (read only)

-- The role the product connects as. It owns nothing and cannot bypass a policy. It is made without
-- a way to sign in: each environment gives it a password of its own (db/migrate.ts does so locally).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'londa_app') THEN
    CREATE ROLE londa_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO londa_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO londa_app;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO londa_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO londa_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO londa_app;--> statement-breakpoint
-- The audit log is only ever added to. The triggers already refuse a change; the role is not given one either.
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM londa_app;--> statement-breakpoint

CREATE FUNCTION londa_org() RETURNS uuid LANGUAGE sql STABLE AS $$
  select nullif(current_setting('app.org_id', true), '')::uuid
$$;--> statement-breakpoint
CREATE FUNCTION londa_gate() RETURNS boolean LANGUAGE sql STABLE AS $$
  select coalesce(current_setting('app.gate', true), '') = 'on'
$$;--> statement-breakpoint
-- Platform access is not a switch anyone can flip to "on". It names a membership, and counts only
-- when that membership is an active platform owner on Londa's own side. The function reads the
-- staff table as its owner, because the caller cannot see another operator's staff.
-- Where the owner is not a superuser the policies bind it too. So the look-up reads as the gate
-- does, and a call made from inside the look-up answers no instead of going round.
-- The two settings are put on for the look-up and put back after it, by hand. Writing them on the
-- function itself (SET app.gate = 'on') needs a superuser, which a hosted database does not give.
-- If the look-up fails, the database undoes the settings with everything else it was doing.
CREATE FUNCTION londa_platform_lookup(who uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
  SET search_path = public AS $$
DECLARE
  gate_was text := coalesce(current_setting('app.gate', true), '');
  check_was text := coalesce(current_setting('app.platform_check', true), '');
  found_one boolean;
BEGIN
  PERFORM set_config('app.gate', 'on', true), set_config('app.platform_check', 'on', true);
  select exists (
    select 1 from org_members m join orgs o on o.id = m.org_id
    where m.id = who and m.removed_at is null and o.kind = 'platform' and 'platform_admin' = any(m.roles)
  ) into found_one;
  PERFORM set_config('app.gate', gate_was, true), set_config('app.platform_check', check_was, true);
  RETURN found_one;
END $$;--> statement-breakpoint
CREATE FUNCTION londa_platform() RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE who text := nullif(current_setting('app.platform', true), '');
BEGIN
  IF who IS NULL OR who !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RETURN false; END IF;
  IF coalesce(current_setting('app.platform_check', true), '') = 'on' THEN RETURN false; END IF;
  RETURN londa_platform_lookup(who::uuid);
END $$;--> statement-breakpoint

-- One call puts a table behind the rule. `reach` says how far Londa's own side reaches into it:
--   'operator'  the operator only: player records and everything worked out from them
--   'platform'  the operator, and the platform owner (the registry, requests, what a grant changes)
--   'gate'      as 'platform', and readable while working out who is asking
CREATE FUNCTION londa_protect(tbl regclass, reach text, org_column text DEFAULT 'org_id') RETURNS void LANGUAGE plpgsql AS $$
DECLARE own text := format('%I = (select londa_org())', org_column);
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tbl);
  EXECUTE format('DROP POLICY IF EXISTS londa_operator ON %s', tbl);
  EXECUTE format('DROP POLICY IF EXISTS londa_platform ON %s', tbl);
  EXECUTE format('DROP POLICY IF EXISTS londa_gate ON %s', tbl);
  EXECUTE format('CREATE POLICY londa_operator ON %s USING (%s) WITH CHECK (%s)', tbl, own, own);
  IF reach IN ('platform', 'gate') THEN
    EXECUTE format('CREATE POLICY londa_platform ON %s USING ((select londa_platform())) WITH CHECK ((select londa_platform()))', tbl);
  END IF;
  IF reach = 'gate' THEN
    EXECUTE format('CREATE POLICY londa_gate ON %s FOR SELECT USING ((select londa_gate()))', tbl);
  END IF;
END $$;--> statement-breakpoint

-- The registry of operators, their staff and invitations: read at the gate, kept by the platform owner.
SELECT londa_protect('orgs', 'gate', 'id');--> statement-breakpoint
SELECT londa_protect('org_members', 'gate');--> statement-breakpoint
SELECT londa_protect('invitations', 'gate');--> statement-breakpoint
-- What the platform owner decides, and what a decision changes: requests, a week reopened, a pack
-- issued again, and the audit entry written to the operator's own log.
SELECT londa_protect('platform_requests', 'platform');--> statement-breakpoint
SELECT londa_protect('runs', 'platform');--> statement-breakpoint
SELECT londa_protect('packs', 'platform');--> statement-breakpoint
SELECT londa_protect('pack_issues', 'platform');--> statement-breakpoint
SELECT londa_protect('audit_log', 'platform');--> statement-breakpoint
-- Everything else that carries org_id is the operator's alone. Londa's own side has no way in.
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    select c.table_name from information_schema.columns c
    join information_schema.tables i on i.table_schema = c.table_schema and i.table_name = c.table_name and i.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'org_id'
      and c.table_name not in ('org_members', 'invitations', 'platform_requests', 'runs', 'packs', 'pack_issues', 'audit_log')
  LOOP
    PERFORM londa_protect(format('public.%I', t.table_name)::regclass, 'operator');
  END LOOP;
END $$;
