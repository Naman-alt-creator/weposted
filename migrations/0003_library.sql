-- Brand voice details, pillars, signatures, first comments, media folders, templates and posting sets.
ALTER TABLE brand_voices
  ADD COLUMN tones jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN use_words jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN channel_rules jsonb NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE workspaces
  ADD COLUMN pillars jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN signatures jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE posts
  ADD COLUMN pillar text NOT NULL DEFAULT '',
  ADD COLUMN first_comment text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE media ADD COLUMN folder text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE templates (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  body text NOT NULL,
  pillar text NOT NULL DEFAULT '',
  used integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX templates_workspace ON templates (workspace_id);
--> statement-breakpoint
CREATE TABLE posting_sets (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  platforms jsonb NOT NULL,
  timing jsonb NOT NULL,
  first_comment text NOT NULL DEFAULT '',
  signature text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX posting_sets_workspace ON posting_sets (workspace_id);
--> statement-breakpoint
ALTER TABLE templates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE posting_sets ENABLE ROW LEVEL SECURITY;
