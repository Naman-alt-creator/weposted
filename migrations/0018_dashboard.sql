-- What WePosted does after someone gives their website: each step, how far it is and what it found.
CREATE TABLE site_runs (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  id text NOT NULL,
  link text NOT NULL,
  steps jsonb NOT NULL DEFAULT '[]',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
--> statement-breakpoint
ALTER TABLE site_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- What someone did with a finding in the Agents Feed that has no place of its own to remember it.
CREATE TABLE feed_marks (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  item text NOT NULL,
  state text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, item)
);
--> statement-breakpoint
ALTER TABLE feed_marks ENABLE ROW LEVEL SECURITY;
