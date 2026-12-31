-- How often each person's API keys and agents called in the current minute.
CREATE TABLE rate_limits (
  id text PRIMARY KEY,
  since timestamptz NOT NULL DEFAULT now(),
  count integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
