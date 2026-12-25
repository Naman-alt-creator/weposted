ALTER TABLE strategies ADD COLUMN source text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE strategies ADD COLUMN skipped jsonb NOT NULL DEFAULT '[]';
