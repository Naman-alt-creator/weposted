ALTER TABLE workspaces ADD COLUMN summary_told date;
--> statement-breakpoint
ALTER TABLE versions ADD COLUMN written jsonb;
--> statement-breakpoint
ALTER TABLE versions ADD COLUMN learned_at timestamptz;
--> statement-breakpoint
CREATE TABLE lessons (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  rule text NOT NULL,
  edits integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX lessons_workspace ON lessons (workspace_id, created_at);
--> statement-breakpoint
CREATE INDEX versions_to_learn ON versions (workspace_id) WHERE edited AND written IS NOT NULL AND learned_at IS NULL;
--> statement-breakpoint
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;
