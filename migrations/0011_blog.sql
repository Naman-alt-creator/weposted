CREATE TABLE blog_posts (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  topic text NOT NULL DEFAULT '',
  cover text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  old_slugs text[] NOT NULL DEFAULT '{}', -- addresses it had while people could read it
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'draft' OR published_at IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX blog_posts_live ON blog_posts (published_at DESC) WHERE status = 'published';
--> statement-breakpoint
ALTER TABLE blog_posts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The only table anyone may read through a host's own web API (Supabase has one): posts whose time has come, and nothing else.
-- There is no policy for adding, changing or deleting, so only the tables' owner, which is WePosted itself, can.
CREATE POLICY blog_posts_live ON blog_posts FOR SELECT USING (status = 'published' AND published_at <= now());
