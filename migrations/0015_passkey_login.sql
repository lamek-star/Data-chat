-- DataChat on D1, part 15: sign in with fingerprint / face (a passkey).
-- Before signing in there is no user yet, so these one-time challenges live
-- apart from webauthn_challenges. Each is used once and expires in 5 minutes
-- (shared/passkeys.js passkeyLoginOptions / passkeyLogin).
CREATE TABLE IF NOT EXISTS webauthn_login_challenges (
  id          TEXT PRIMARY KEY,
  challenge   TEXT NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS webauthn_login_challenges_expiry ON webauthn_login_challenges(expires_at);
