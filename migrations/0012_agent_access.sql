-- An AI agent that signed in through the browser is a key with an end date: a short-lived key, and a second secret that gets the next one.
ALTER TABLE api_keys ADD COLUMN client_id text;
--> statement-breakpoint
ALTER TABLE api_keys ADD COLUMN sent_to text; -- where the agent asked to be sent back to, such as claude.ai
--> statement-breakpoint
ALTER TABLE api_keys ADD COLUMN expires_at timestamptz;
--> statement-breakpoint
ALTER TABLE api_keys ADD COLUMN refresh_hash text UNIQUE;
--> statement-breakpoint
ALTER TABLE api_keys ADD COLUMN old_refresh_hash text;
--> statement-breakpoint
ALTER TABLE api_keys ADD COLUMN refreshed_at timestamptz;
--> statement-breakpoint
ALTER TABLE api_keys ADD COLUMN refresh_expires_at timestamptz;
--> statement-breakpoint
CREATE INDEX api_keys_old_refresh ON api_keys (old_refresh_hash) WHERE old_refresh_hash IS NOT NULL;
--> statement-breakpoint
-- What a person has just allowed, for the few seconds until the agent collects it. Each works once.
CREATE TABLE agent_codes (
  hash text PRIMARY KEY,
  client_id text NOT NULL,
  name text NOT NULL,
  redirect_uri text NOT NULL,
  challenge text NOT NULL,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scopes jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE agent_codes ENABLE ROW LEVEL SECURITY;
