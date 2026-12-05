CREATE TABLE "support_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"platform_member_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"by_label" text NOT NULL,
	"reason" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_how" text
);
--> statement-breakpoint
ALTER TABLE "org_members" ADD COLUMN "support_for" uuid;--> statement-breakpoint
ALTER TABLE "sign_in_attempts" ADD COLUMN "cleared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "support_sessions" ADD CONSTRAINT "support_sessions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_sessions" ADD CONSTRAINT "support_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_sessions" ADD CONSTRAINT "support_sessions_platform_member_id_org_members_id_fk" FOREIGN KEY ("platform_member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_sessions" ADD CONSTRAINT "support_sessions_member_id_org_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."org_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_sessions_org_idx" ON "support_sessions" USING btree ("org_id","started_at");--> statement-breakpoint
CREATE INDEX "support_sessions_user_idx" ON "support_sessions" USING btree ("user_id","expires_at");--> statement-breakpoint

-- Support access. The operator reads its own (Settings shows who from Londa worked there and why),
-- the platform owner reads all, and it is read while working out who is asking.
SELECT londa_protect('support_sessions', 'gate');--> statement-breakpoint
-- Only a platform owner opens one, and it opens for themself. Afterwards it can only be ended, once.
CREATE FUNCTION londa_support_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'londa_app' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT londa_platform() OR NEW.platform_member_id::text IS DISTINCT FROM nullif(current_setting('app.platform', true), '') THEN
      RAISE EXCEPTION 'Only a platform owner opens support access, and only for themself.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL
     OR (to_jsonb(NEW) - 'ended_at' - 'ended_how') IS DISTINCT FROM (to_jsonb(OLD) - 'ended_at' - 'ended_how') THEN
    RAISE EXCEPTION 'Support access can only be ended, once.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER londa_support_guard BEFORE INSERT OR UPDATE ON support_sessions FOR EACH ROW EXECUTE FUNCTION londa_support_guard();--> statement-breakpoint

-- The platform's figures. Player records have no platform policy, and this does not give them one:
-- it answers with counts and dates for each operator, never a row, and only to a platform owner.
-- It reads each operator's tables as that operator, one at a time, so it works where the owner of
-- the database is bound by the policies too.
CREATE FUNCTION londa_platform_figures(since timestamptz) RETURNS TABLE (
  op_id uuid, n_players bigint, n_raw bigint, n_imports bigint, n_imports_since bigint, last_import timestamptz, data_to timestamptz,
  n_keep bigint, n_protect bigint, n_locked bigint, n_lists bigint, n_packs_signed bigint, n_jobs_failed bigint, n_jobs_open bigint
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; was text := coalesce(current_setting('app.org_id', true), ''); newest uuid;
BEGIN
  IF NOT londa_platform() THEN
    RAISE EXCEPTION 'Only the platform owner reads the platform''s figures.' USING ERRCODE = '42501';
  END IF;
  FOR o IN SELECT g.id FROM orgs g WHERE g.kind = 'operator' ORDER BY g.name LOOP
    PERFORM set_config('app.org_id', o.id::text, true);
    op_id := o.id;
    SELECT count(*) INTO n_players FROM players p WHERE p.org_id = o.id;
    n_raw := (SELECT count(*) FROM bets x WHERE x.org_id = o.id) + (SELECT count(*) FROM deposits x WHERE x.org_id = o.id)
           + (SELECT count(*) FROM withdrawals x WHERE x.org_id = o.id) + (SELECT count(*) FROM game_sessions x WHERE x.org_id = o.id)
           + (SELECT count(*) FROM bonuses x WHERE x.org_id = o.id);
    SELECT count(*), count(*) FILTER (WHERE i.committed_at >= since), max(i.committed_at), max(i.data_to)
      INTO n_imports, n_imports_since, last_import, data_to FROM imports i WHERE i.org_id = o.id AND i.committed_at IS NOT NULL;
    SELECT r.id INTO newest FROM runs r WHERE r.org_id = o.id ORDER BY r.as_of DESC LIMIT 1;
    SELECT count(*) FILTER (WHERE rp.keep_level <> 'none'), count(*) FILTER (WHERE rp.protect_level <> 'none')
      INTO n_keep, n_protect FROM run_players rp WHERE rp.org_id = o.id AND rp.run_id = newest;
    SELECT count(*) INTO n_locked FROM locks l WHERE l.org_id = o.id AND l.ended_at IS NULL;
    SELECT count(*) INTO n_lists FROM promo_lists pl WHERE pl.org_id = o.id;
    SELECT count(*) INTO n_packs_signed FROM packs k WHERE k.org_id = o.id AND k.signed_at IS NOT NULL;
    SELECT count(*) FILTER (WHERE j.status = 'failed' AND j.created_at >= since), count(*) FILTER (WHERE j.status IN ('queued', 'running'))
      INTO n_jobs_failed, n_jobs_open FROM jobs j WHERE j.org_id = o.id;
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('app.org_id', was, true);
END $$;--> statement-breakpoint

-- Background work across operators, for the platform owner: what it is, how far it got, how it
-- ended. Never what it was given to work with.
CREATE FUNCTION londa_platform_work(since timestamptz) RETURNS TABLE (
  id uuid, op_id uuid, kind text, status text, step text, done integer, total integer, error text, by_label text, attempts integer,
  created_at timestamptz, started_at timestamptz, finished_at timestamptz
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; was text := coalesce(current_setting('app.org_id', true), '');
BEGIN
  IF NOT londa_platform() THEN
    RAISE EXCEPTION 'Only the platform owner reads the platform''s work.' USING ERRCODE = '42501';
  END IF;
  FOR o IN SELECT g.id FROM orgs g LOOP
    PERFORM set_config('app.org_id', o.id::text, true);
    RETURN QUERY SELECT j.id, j.org_id, j.kind, j.status, j.step, j.done, j.total, j.error, j.by_label, j.attempts, j.created_at, j.started_at, j.finished_at
      FROM jobs j WHERE j.org_id = o.id AND (j.status IN ('queued', 'running') OR j.created_at >= since) ORDER BY j.seq DESC LIMIT 200;
  END LOOP;
  PERFORM set_config('app.org_id', was, true);
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION londa_platform_figures(timestamptz) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION londa_platform_work(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION londa_platform_figures(timestamptz) TO londa_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION londa_platform_work(timestamptz) TO londa_app;
