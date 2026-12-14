-- DataChat on D1, part 12: community credit.
-- A group's owner (or a DataChat admin, for the main communities) gives a
-- member credit in one currency. Each delivery the member makes is deducted;
-- repayments the owner records restore it. The balance is never stored: it
-- is the sum of an append-only list of entries, kept in whole cents, and a
-- delivery is only written if the balance covers it (shared/credit.js).
CREATE TABLE IF NOT EXISTS credit_lines (
  id            TEXT PRIMARY KEY,
  community_id  TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  member_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency      TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  UNIQUE (community_id, member_id, currency)
);
CREATE INDEX IF NOT EXISTS credit_lines_by_member ON credit_lines(member_id);

CREATE TABLE IF NOT EXISTS credit_entries (
  id            TEXT PRIMARY KEY,
  line_id       TEXT NOT NULL REFERENCES credit_lines(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('grant', 'delivery', 'repayment', 'reversal')),
  amount_minor  INTEGER NOT NULL,                     -- + adds credit, - uses it (cents)
  reference     TEXT,                                 -- the transaction for a delivery / reversal
  note          TEXT,
  created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS credit_entries_by_line ON credit_entries(line_id, created_at);
-- One delivery and at most one reversal per transaction per line.
CREATE UNIQUE INDEX IF NOT EXISTS credit_one_delivery ON credit_entries(line_id, reference) WHERE kind = 'delivery';
CREATE UNIQUE INDEX IF NOT EXISTS credit_one_reversal ON credit_entries(line_id, reference) WHERE kind = 'reversal';
