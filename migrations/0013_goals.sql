-- What someone wants from posting, and the kinds of posts they want to publish. Asked in setup.
ALTER TABLE brand_voices ADD COLUMN goals jsonb NOT NULL DEFAULT '[]', ADD COLUMN content_types jsonb NOT NULL DEFAULT '[]';
