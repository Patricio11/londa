-- Phase 11, from the load test (50 000 players, 4.4 million rows): what the query plans asked for.

-- Results on Keep and Protect ask, for each week, who deposited and who bet. The plan read 33 000
-- pages of player_days to answer from 78 000 rows, because the rows of one week are spread through
-- the table. With the three columns in the index the answer comes from the index alone: 174 ms to 18 ms.
CREATE INDEX IF NOT EXISTS "player_days_day_cover_idx" ON "player_days" ("org_id", "day") INCLUDE ("player_code", "dep_cents", "bet_count");--> statement-breakpoint

-- That index is read alone only once the table's pages are marked as wholly visible. The product
-- does that itself straight after a large change (db/client.ts tidy), which its role must be allowed to do.
GRANT MAINTAIN ON ALL TABLES IN SCHEMA public TO londa_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT MAINTAIN ON TABLES TO londa_app;
