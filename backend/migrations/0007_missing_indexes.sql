-- Migration 0007: Add missing foreign-key lookup indexes inside schema "site".
--
-- What this file creates:
-- - push_subscriptions_person: speeds up listing, queueing, and clearing push devices per person.
-- - push_deliveries_subscription: speeds up cascading deletes and lookups when a push subscription is removed.
-- - help_comments_person: speeds up ownership checks and cascading deletes on Help Desk comments per person.

CREATE INDEX IF NOT EXISTS push_subscriptions_person ON push_subscriptions (person_id);
CREATE INDEX IF NOT EXISTS push_deliveries_subscription ON push_deliveries (subscription_id);
CREATE INDEX IF NOT EXISTS help_comments_person ON help_comments (person_id);
