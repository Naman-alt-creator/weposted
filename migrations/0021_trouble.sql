-- What went wrong on this server, for the person who runs it. Alike errors share a row. Holds no one's texts, addresses or keys.
CREATE TABLE trouble (
  id text PRIMARY KEY,
  place text NOT NULL,
  message text NOT NULL,
  times integer NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  told_at timestamptz
);
--> statement-breakpoint
ALTER TABLE trouble ENABLE ROW LEVEL SECURITY;
