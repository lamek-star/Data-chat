-- Devices that receive push notifications while DataChat is closed:
-- browsers through Web Push (kind 'web': endpoint + keys) and the Android
-- app through Firebase Cloud Messaging (kind 'fcm': device token in endpoint).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('web', 'fcm')),
  endpoint      TEXT NOT NULL UNIQUE,      -- Web Push URL, or the FCM token
  p256dh        TEXT NOT NULL DEFAULT '',  -- Web Push only: browser public key
  auth          TEXT NOT NULL DEFAULT '',  -- Web Push only: auth secret
  created_at    INTEGER NOT NULL,
  last_used_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subscriptions_by_user ON push_subscriptions(user_id);
