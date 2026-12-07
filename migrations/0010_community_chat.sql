-- DataChat on D1, part 10: group chat inside communities, like a WhatsApp
-- group. Only members read and write (shared/communityChat.js); a group's
-- messages go when the group is deleted.
CREATE TABLE IF NOT EXISTS community_messages (
  id            TEXT PRIMARY KEY,                    -- UUID chosen by the sender's app
  community_id  TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  sender_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind          TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'voice', 'notice')),
  body          TEXT NOT NULL,                       -- text, a voice data URL, or a notice
  created_at    INTEGER NOT NULL                     -- unix milliseconds
);
CREATE INDEX IF NOT EXISTS community_messages_by_group ON community_messages(community_id, created_at);
CREATE INDEX IF NOT EXISTS community_messages_by_sender ON community_messages(sender_id, created_at);
