CREATE TABLE "connector_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"connector_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"modified_at" timestamp with time zone NOT NULL,
	"file_hash" text,
	"import_id" uuid,
	"status" text NOT NULL,
	"note" text,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connectors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"drop_account" text,
	"public_key" text,
	"provisioned_at" timestamp with time zone,
	"host" text,
	"port" integer,
	"username" text,
	"folder" text,
	"auth" text,
	"secret_cipher" text,
	"secret_hint" text,
	"host_key" text,
	"tested_at" timestamp with time zone,
	"on" boolean DEFAULT false NOT NULL,
	"switched_at" timestamp with time zone,
	"switched_by_label" text,
	"schedule" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"next_look_at" timestamp with time zone,
	"last_look_at" timestamp with time zone,
	"last_look_ok" boolean,
	"last_look_message" text,
	"failing_since" timestamp with time zone,
	"due_checked" timestamp with time zone,
	"missing" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_label" text NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by_label" text,
	CONSTRAINT "connectors_drop_account_unique" UNIQUE("drop_account")
);
--> statement-breakpoint
ALTER TABLE "connector_files" ADD CONSTRAINT "connector_files_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_files" ADD CONSTRAINT "connector_files_connector_id_connectors_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."connectors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connector_files" ADD CONSTRAINT "connector_files_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connectors" ADD CONSTRAINT "connectors_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connector_files_connector_idx" ON "connector_files" USING btree ("connector_id","at");--> statement-breakpoint
CREATE INDEX "connector_files_org_idx" ON "connector_files" USING btree ("org_id","at");--> statement-breakpoint
CREATE INDEX "connectors_org_idx" ON "connectors" USING btree ("org_id");--> statement-breakpoint

-- Connectors. The operator reads and runs its own. The platform owner sets one up and sees how
-- each is doing, so Londa can tell an operator its files have stopped before the operator notices.
SELECT londa_protect('connectors', 'platform');--> statement-breakpoint
-- What a connector brought in is the operator's alone, like the imports it became.
SELECT londa_protect('connector_files', 'operator');--> statement-breakpoint
-- Only the platform owner makes or removes a connector, and what it is never changes afterwards.
CREATE FUNCTION londa_connector_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'londa_app' OR londa_platform() THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Only the platform owner sets up or removes a connector.' USING ERRCODE = '42501';
  END IF;
  IF (NEW.id, NEW.org_id, NEW.kind, NEW.drop_account, NEW.created_at, NEW.created_by_label, NEW.removed_at, NEW.removed_by_label)
     IS DISTINCT FROM (OLD.id, OLD.org_id, OLD.kind, OLD.drop_account, OLD.created_at, OLD.created_by_label, OLD.removed_at, OLD.removed_by_label) THEN
    RAISE EXCEPTION 'What a connector is, and whether it is removed, is the platform owner''s to change.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER londa_connector_guard BEFORE INSERT OR UPDATE OR DELETE ON connectors FOR EACH ROW EXECUTE FUNCTION londa_connector_guard();
