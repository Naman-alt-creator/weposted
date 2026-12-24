CREATE TABLE users (
  id text PRIMARY KEY, email text NOT NULL UNIQUE, name text, image text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE workspaces (
  id text PRIMARY KEY, name text NOT NULL, timezone text NOT NULL DEFAULT 'UTC',
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE members (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner', created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
--> statement-breakpoint
CREATE TABLE brand_voices (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  website text, about text NOT NULL DEFAULT '', audience text NOT NULL DEFAULT '', tone text NOT NULL DEFAULT '',
  banned_words jsonb NOT NULL DEFAULT '[]', samples jsonb NOT NULL DEFAULT '[]', call_to_action text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE media (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL, mime text NOT NULL, name text NOT NULL, bytes bigint NOT NULL,
  width integer, height integer, duration_ms integer, alt text NOT NULL DEFAULT '', storage_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX media_ws_idx ON media (workspace_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE posts (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by text REFERENCES users(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '', media_ids jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX posts_ws_idx ON posts (workspace_id, updated_at DESC);
--> statement-breakpoint
CREATE TABLE accounts (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  platform text NOT NULL, external_id text NOT NULL, handle text NOT NULL, name text NOT NULL DEFAULT '', avatar text,
  status text NOT NULL DEFAULT 'active', sandbox boolean NOT NULL DEFAULT false,
  access_token text, refresh_token text, token_issued_at timestamptz, expires_at timestamptz,
  app text, meta jsonb NOT NULL DEFAULT '{}', scopes text NOT NULL DEFAULT '', refresh_lock timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, platform, external_id)
);
--> statement-breakpoint
CREATE TABLE versions (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  platform text NOT NULL, account_id text REFERENCES accounts(id) ON DELETE SET NULL,
  format text NOT NULL, content jsonb NOT NULL, media_ids jsonb NOT NULL DEFAULT '[]', settings jsonb NOT NULL DEFAULT '{}',
  edited boolean NOT NULL DEFAULT false, source_hash text, notes jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','publishing','published','needs_action','failed')),
  scheduled_at timestamptz, published_at timestamptz, external_id text, external_url text,
  error_code text, error_message text, progress jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX versions_post_idx ON versions (post_id);
--> statement-breakpoint
CREATE INDEX versions_calendar_idx ON versions (workspace_id, scheduled_at);
--> statement-breakpoint
CREATE INDEX versions_due_idx ON versions (scheduled_at) WHERE status = 'scheduled';
--> statement-breakpoint
CREATE INDEX versions_published_idx ON versions (published_at) WHERE status = 'published';
--> statement-breakpoint
CREATE TABLE oauth_states (
  state text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform text NOT NULL, data text NOT NULL, stage text NOT NULL DEFAULT 'signin', expires_at timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE queue_slots (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  platform text, weekday integer NOT NULL CHECK (weekday BETWEEN 0 AND 6), time text NOT NULL
);
--> statement-breakpoint
CREATE INDEX queue_slots_ws_idx ON queue_slots (workspace_id);
--> statement-breakpoint
CREATE TABLE publish_attempts (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  version_id text NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  outcome text NOT NULL, code text, message text, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX publish_attempts_version_idx ON publish_attempts (version_id, created_at);
--> statement-breakpoint
CREATE TABLE metrics (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  version_id text NOT NULL REFERENCES versions(id) ON DELETE CASCADE,
  impressions integer, reach integer, likes integer, comments integer, shares integer, saves integer, clicks integer,
  captured_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX metrics_version_idx ON metrics (version_id, captured_at DESC);
--> statement-breakpoint
CREATE TABLE follower_counts (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, day date NOT NULL,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, followers integer NOT NULL,
  PRIMARY KEY (account_id, day)
);
--> statement-breakpoint
CREATE TABLE notifications (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  type text NOT NULL, title text NOT NULL, body text NOT NULL DEFAULT '',
  version_id text REFERENCES versions(id) ON DELETE CASCADE, account_id text REFERENCES accounts(id) ON DELETE CASCADE,
  read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX notifications_ws_idx ON notifications (workspace_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE api_keys (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL, prefix text NOT NULL, hash text NOT NULL UNIQUE, scopes jsonb NOT NULL,
  last_used_at timestamptz, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE ai_calls (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task text NOT NULL, model text NOT NULL, input_tokens integer NOT NULL DEFAULT 0, output_tokens integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX ai_calls_ws_idx ON ai_calls (workspace_id, created_at);
--> statement-breakpoint
CREATE TABLE jobs (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  type text NOT NULL, dedupe_key text, payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'queued', attempts integer NOT NULL DEFAULT 0,
  run_at timestamptz NOT NULL DEFAULT now(), locked_at timestamptz, last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX jobs_due_idx ON jobs (run_at) WHERE status = 'queued';
--> statement-breakpoint
CREATE UNIQUE INDEX jobs_dedupe_idx ON jobs (dedupe_key) WHERE status IN ('queued', 'running');
--> statement-breakpoint
CREATE TABLE audit_log (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id text, via text NOT NULL, action text NOT NULL, target text, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX audit_log_ws_idx ON audit_log (workspace_id, created_at DESC);
