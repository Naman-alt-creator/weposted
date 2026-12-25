ALTER TABLE workspaces ADD COLUMN auto_plan boolean NOT NULL DEFAULT true;
--> statement-breakpoint
CREATE TABLE weeks (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  starts date NOT NULL,
  status text NOT NULL DEFAULT 'planning',
  note text NOT NULL DEFAULT '',
  approved_at timestamptz,
  told_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, starts)
);
--> statement-breakpoint
CREATE TABLE week_posts (
  id text PRIMARY KEY,
  workspace_id text NOT NULL,
  starts date NOT NULL,
  at timestamptz NOT NULL,
  topic text NOT NULL DEFAULT '',
  title text NOT NULL,
  angle text NOT NULL DEFAULT '',
  lines jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'writing',
  error text NOT NULL DEFAULT '',
  notes jsonb NOT NULL DEFAULT '[]',
  post_id text REFERENCES posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, starts) REFERENCES weeks(workspace_id, starts) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX week_posts_week ON week_posts (workspace_id, starts);
--> statement-breakpoint
CREATE INDEX week_posts_post ON week_posts (post_id);
--> statement-breakpoint
ALTER TABLE weeks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE week_posts ENABLE ROW LEVEL SECURITY;
