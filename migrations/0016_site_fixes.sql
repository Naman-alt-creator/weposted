-- The questions a brand's own pages should answer, for the AEO agent.
ALTER TABLE search_setups ADD COLUMN asks jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
-- The one repository the Coding agent may propose changes to. Keys are encrypted; a GitHub App needs none here.
CREATE TABLE code_links (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL,
  access_token text,
  repos jsonb NOT NULL DEFAULT '[]',
  repo text NOT NULL DEFAULT '',
  branch text NOT NULL DEFAULT '',
  public boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
-- The pull requests it opened. One is worked on at a time, so two never change the same lines.
CREATE TABLE code_fixes (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  repo text NOT NULL,
  status text NOT NULL DEFAULT 'working',
  number integer,
  url text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  tasks jsonb NOT NULL DEFAULT '[]',
  changes jsonb NOT NULL DEFAULT '[]',
  skipped jsonb NOT NULL DEFAULT '[]',
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX code_fixes_ws ON code_fixes (workspace_id, created_at);
--> statement-breakpoint
CREATE UNIQUE INDEX code_fixes_one ON code_fixes (workspace_id) WHERE status IN ('working', 'open');
--> statement-breakpoint
ALTER TABLE code_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE code_fixes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The pull request that proposes an article to the repository their site is made from.
ALTER TABLE articles ADD COLUMN pull text NOT NULL DEFAULT '';
