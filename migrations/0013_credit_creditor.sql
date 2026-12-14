-- DataChat on D1, part 13: who is owed.
-- Credit works like this: a member (the sender) asks another member to pay
-- cash to someone; the one who pays uses their own money, so the sender now
-- owes them. The group owner's credit limit caps how much a sender may owe.
-- Each delivery, repayment and reversal records the creditor (who is owed),
-- so the app can say "Ana owes you AED 1,500" (shared/credit.js).
ALTER TABLE credit_entries ADD COLUMN creditor_id TEXT REFERENCES users(id) ON DELETE SET NULL;
-- Earlier deliveries were made by the line's own member spending their own
-- credit; those can't be a debt to themselves, so only others become creditors.
UPDATE credit_entries SET creditor_id = created_by
 WHERE kind IN ('delivery', 'reversal') AND creditor_id IS NULL
   AND created_by <> (SELECT member_id FROM credit_lines WHERE credit_lines.id = credit_entries.line_id);
CREATE INDEX IF NOT EXISTS credit_entries_by_creditor ON credit_entries(creditor_id, line_id);
