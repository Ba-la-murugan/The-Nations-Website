-- Migration 0004: Web Push delivery queue and automatic queueing trigger.
--
-- What this file creates:
-- - push_deliveries: tracks each pending or finished browser push notification
--   for a specific user device, including retry count, last error message, and
--   completion time. Rows are removed automatically if the notification or
--   device subscription is deleted.
-- - push_deliveries_open: fast index for finding unsent deliveries waiting to be sent.
-- - queue_push_deliveries() and notifications_queue_push trigger: whenever a new
--   notification is inserted for a person, automatically queues one delivery row
--   for each browser push device that person has turned on.

CREATE TABLE push_deliveries (
  notification_id text NOT NULL REFERENCES notifications (id) ON DELETE CASCADE,
  subscription_id text NOT NULL REFERENCES push_subscriptions (id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz,
  PRIMARY KEY (notification_id, subscription_id)
);

CREATE INDEX push_deliveries_open ON push_deliveries (created_at) WHERE done_at IS NULL;

CREATE FUNCTION queue_push_deliveries() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO push_deliveries (notification_id, subscription_id)
  SELECT NEW.id, s.id FROM push_subscriptions s WHERE s.person_id = NEW.person_id
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER notifications_queue_push
AFTER INSERT ON notifications
FOR EACH ROW EXECUTE FUNCTION queue_push_deliveries();
