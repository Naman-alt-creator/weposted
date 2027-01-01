-- Someone's own OpenAI key, on a server with paid plans. While it works, the plan's limits on AI work don't apply.
CREATE TABLE ai_keys (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  key text NOT NULL,
  hint text NOT NULL,
  problem text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE ai_keys ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Paid for with that key, so it costs this server nothing.
ALTER TABLE ai_calls ADD COLUMN own boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- The GitHub repository whose releases become posts, and the last moment it knows about.
CREATE TABLE release_watches (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  repo text NOT NULL,
  watching boolean NOT NULL DEFAULT true,
  since timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  said text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE release_watches ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- What a post is about, when that is a release. Such a post isn't part of a planned week.
ALTER TABLE week_posts ADD COLUMN link text NOT NULL DEFAULT '';
--> statement-breakpoint
-- Why the Writer agent brought a page up to date without being asked.
ALTER TABLE articles ADD COLUMN why text NOT NULL DEFAULT '';
