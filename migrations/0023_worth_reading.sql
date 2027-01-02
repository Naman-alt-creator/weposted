-- What a planned post is for (help, story or product), the question it answers and what it teaches.
ALTER TABLE week_posts ADD COLUMN IF NOT EXISTS brief jsonb NOT NULL DEFAULT '{}';
