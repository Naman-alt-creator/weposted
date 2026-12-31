-- What someone says about themselves. The agents write and plan from it.
ALTER TABLE brand_voices ADD COLUMN role text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE brand_voices ADD COLUMN team text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE brand_voices ADD COLUMN market text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE brand_voices ADD COLUMN does_now text NOT NULL DEFAULT '';
--> statement-breakpoint
-- Text files added to a chat message.
ALTER TABLE chat_messages ADD COLUMN files jsonb NOT NULL DEFAULT '[]';
