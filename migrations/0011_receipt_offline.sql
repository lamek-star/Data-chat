-- DataChat on D1, part 11: confirming receipt in person, with no internet.
-- The receiver's phone signs its answer with a key that never leaves the
-- phone; only the public half is stored here. When the sender's app is back
-- online it uploads the signed answer, and the server checks the signature
-- before recording the receipt (shared/receipts.js).
CREATE TABLE IF NOT EXISTS receipt_device_keys (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_id      TEXT NOT NULL,                          -- random, chosen by the phone
  public_jwk  TEXT NOT NULL,                          -- ECDSA P-256 public key (JSON)
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, key_id)
);

ALTER TABLE receipt_requests ADD COLUMN method TEXT NOT NULL DEFAULT 'chat'; -- 'chat' | 'in_person'
ALTER TABLE receipt_requests ADD COLUMN nonce TEXT;                          -- one-time code from the sender's QR
ALTER TABLE receipt_requests ADD COLUMN proof TEXT;                          -- the receiver's signed answer (JSON)
CREATE UNIQUE INDEX IF NOT EXISTS receipts_unique_nonce ON receipt_requests(sender_id, nonce) WHERE nonce IS NOT NULL;
