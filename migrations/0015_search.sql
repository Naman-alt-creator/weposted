-- What the SEO, GEO and Writer agents keep for a brand.
CREATE TABLE search_setups (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  link text NOT NULL DEFAULT '',
  name text NOT NULL DEFAULT '',
  questions jsonb NOT NULL DEFAULT '[]',
  topics jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE search_checks (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX search_checks_ws ON search_checks (workspace_id, kind, created_at);
--> statement-breakpoint
CREATE TABLE articles (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  phrase text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  slug text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  notes jsonb NOT NULL DEFAULT '[]',
  gaps jsonb NOT NULL DEFAULT '[]',
  sources jsonb NOT NULL DEFAULT '[]',
  post_id text REFERENCES posts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX articles_ws ON articles (workspace_id, updated_at);
--> statement-breakpoint
ALTER TABLE ai_calls ADD COLUMN searches integer NOT NULL DEFAULT 0;
--> statement-breakpoint
-- What the agents do by themselves, the sites they compare with, and the words the Reddit agent looks for.
ALTER TABLE search_setups ADD COLUMN auto jsonb NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE search_setups ADD COLUMN rivals jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE search_setups ADD COLUMN words jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN media_id text REFERENCES media(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE threads (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  url text NOT NULL,
  community text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  asks text NOT NULL DEFAULT '',
  why text NOT NULL DEFAULT '',
  fit text NOT NULL DEFAULT 'some',
  status text NOT NULL DEFAULT 'new',
  reply text NOT NULL DEFAULT '',
  rules jsonb NOT NULL DEFAULT '[]',
  notes jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, url)
);
--> statement-breakpoint
-- A brand's read-only link to Google Search Console and Google Analytics.
CREATE TABLE google_links (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active',
  sites jsonb NOT NULL DEFAULT '[]',
  properties jsonb NOT NULL DEFAULT '[]',
  site text NOT NULL DEFAULT '',
  property text NOT NULL DEFAULT '',
  numbers jsonb,
  checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE google_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE search_setups ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE search_checks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE articles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE threads ENABLE ROW LEVEL SECURITY;
