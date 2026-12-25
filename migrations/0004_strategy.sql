CREATE TABLE strategies (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  link text NOT NULL,
  pages jsonb NOT NULL DEFAULT '[]',
  plan jsonb NOT NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE strategies ENABLE ROW LEVEL SECURITY;
