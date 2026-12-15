-- DataChat on D1, part 14: public and private groups.
-- Public: listed in Community for everyone. Private: hidden from anyone who
-- isn't a member; people join with the group's invite code (or its link).
-- Separately, the owner decides whether new members need approval.
-- Existing groups keep how they worked: public, approval needed.
ALTER TABLE communities ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private'));
ALTER TABLE communities ADD COLUMN require_approval INTEGER NOT NULL DEFAULT 1;
ALTER TABLE communities ADD COLUMN invite_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS communities_invite_code ON communities(invite_code) WHERE invite_code IS NOT NULL;
-- Communities run by DataChat stay open to everyone, joining at once.
UPDATE communities SET require_approval = 0 WHERE owner_id IS NULL;
