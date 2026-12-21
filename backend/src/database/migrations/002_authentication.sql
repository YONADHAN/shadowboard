CREATE TABLE IF NOT EXISTS users (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  email             TEXT NOT NULL,
  password_hash     TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
  is_email_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_email_verified IN (0, 1)),
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users (email);
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role);

CREATE TABLE IF NOT EXISTS email_verifications (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash     TEXT NOT NULL,
  expires_at     INTEGER NOT NULL,
  verified_at    INTEGER,
  invalidated_at INTEGER,
  created_at     INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_email_verifications_token_hash ON email_verifications (token_hash);
CREATE INDEX IF NOT EXISTS ix_email_verifications_user ON email_verifications (user_id, created_at);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose        TEXT NOT NULL CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET')),
  otp_hash       TEXT NOT NULL,
  expires_at     INTEGER NOT NULL,
  attempts       INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  consumed_at    INTEGER,
  invalidated_at INTEGER,
  created_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_otp_challenges_user_purpose ON otp_challenges (user_id, purpose, created_at);

CREATE TABLE IF NOT EXISTS refresh_sessions (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash             TEXT NOT NULL,
  family_id              TEXT NOT NULL,
  expires_at             INTEGER NOT NULL,
  revoked_at             INTEGER,
  revoked_reason         TEXT CHECK (
    revoked_reason IS NULL
    OR revoked_reason IN ('ROTATED', 'LOGOUT', 'LOGOUT_ALL', 'REUSE_DETECTED', 'ACCOUNT_INACTIVE')
  ),
  replaced_by_session_id TEXT REFERENCES refresh_sessions (id) ON DELETE SET NULL,
  created_at             INTEGER NOT NULL,
  last_used_at           INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_refresh_sessions_token_hash ON refresh_sessions (token_hash);
CREATE INDEX IF NOT EXISTS ix_refresh_sessions_family ON refresh_sessions (family_id);
CREATE INDEX IF NOT EXISTS ix_refresh_sessions_user_active ON refresh_sessions (user_id, revoked_at);
