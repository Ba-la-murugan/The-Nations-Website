-- 0004: the Web Push delivery queue (S21, T-P8-03). A new notification queues
-- one delivery for each device its person has already turned on, so the job can
-- send it, try a failure again at most three times, and drop a device the push
-- service reports as gone. Nothing about a notification leaves the site until
-- the job sends it for that person's own devices.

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
