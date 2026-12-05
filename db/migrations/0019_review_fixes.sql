-- Phase 12, from the security review. The email log holds the text of every email Londa wrote,
-- and while no email service is switched on that text still carries a working invitation or
-- reset link. Any part of the product may add to the log. Only the platform owner may read it,
-- and now the database says so as well as the screen.
ALTER TABLE email_log ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE email_log FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY londa_write ON email_log FOR INSERT WITH CHECK (true);--> statement-breakpoint
CREATE POLICY londa_platform ON email_log USING ((select londa_platform())) WITH CHECK ((select londa_platform()));
