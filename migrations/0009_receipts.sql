-- DataChat on D1, part 9: the receiver confirms a payment arrived.
-- The sender's transaction record never leaves the sender's account: a
-- request carries only the reference and the amount the receiver should
-- have received. The receiver's answer (and when) is kept here; the
-- sender's app reads it back and updates its own record (shared/receipts.js).
CREATE TABLE IF NOT EXISTS receipt_requests (
  id            TEXT PRIMARY KEY,
  sender_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference     TEXT NOT NULL,                       -- the sender's record id
  amount        REAL NOT NULL,
  currency      TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'received', 'not_received', 'cancelled')),
  note          TEXT,                                -- receiver's short note, optional
  created_at    INTEGER NOT NULL,
  responded_at  INTEGER,
  CHECK (sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS receipts_by_sender ON receipt_requests(sender_id, created_at);
CREATE INDEX IF NOT EXISTS receipts_by_recipient ON receipt_requests(recipient_id, status, created_at);
