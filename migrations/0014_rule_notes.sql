-- For each channel's rules: when one was added, the last day it applies, and which instruction for every channel it takes the place of.
ALTER TABLE brand_voices ADD COLUMN rule_notes jsonb NOT NULL DEFAULT '{}';
