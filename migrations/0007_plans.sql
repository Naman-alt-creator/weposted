ALTER TABLE users ADD COLUMN workspace_id text REFERENCES workspaces(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE subscriptions (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider_id text NOT NULL UNIQUE,
  customer_id text NOT NULL,
  plan text NOT NULL,
  next_plan text,
  status text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  cancel_at_end boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE billing_events (
  id text PRIMARY KEY,
  type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE usage (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id text REFERENCES workspaces(id) ON DELETE SET NULL,
  kind text NOT NULL,
  ref text,
  amount integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX usage_user ON usage (user_id, kind, created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX usage_once ON usage (kind, ref) WHERE ref IS NOT NULL;
--> statement-breakpoint
CREATE TABLE invites (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE approval_links (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  post_ids jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX approval_links_workspace ON approval_links (workspace_id, created_at);
--> statement-breakpoint
CREATE TABLE approvals (
  version_id text PRIMARY KEY REFERENCES versions(id) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  link_id text REFERENCES approval_links(id) ON DELETE SET NULL,
  decision text NOT NULL,
  by_name text NOT NULL,
  note text NOT NULL DEFAULT '',
  seen text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE billing_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE approval_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
