-- Whether a plan was paid with real money. Plans bought while trying payments out stop counting once real payments are on.
-- Empty for plans from before this column: those count until the payment service is asked about them again.
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS live boolean;
