CREATE TABLE IF NOT EXISTS policies (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description        TEXT,
  category           TEXT NOT NULL CHECK (length(trim(category)) > 0),
  status             TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  current_version_id TEXT,
  created_by         TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  FOREIGN KEY (id, current_version_id) REFERENCES policy_versions (policy_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS ix_policies_created_at ON policies (created_at DESC);
CREATE INDEX IF NOT EXISTS ix_policies_category ON policies (category);
CREATE INDEX IF NOT EXISTS ix_policies_status ON policies (status);
CREATE INDEX IF NOT EXISTS ix_policies_created_by ON policies (created_by);
CREATE INDEX IF NOT EXISTS ix_policies_current_version ON policies (current_version_id);

CREATE TABLE IF NOT EXISTS policy_versions (
  id                TEXT PRIMARY KEY,
  policy_id         TEXT NOT NULL REFERENCES policies (id) ON DELETE RESTRICT,
  version_number    INTEGER NOT NULL CHECK (version_number >= 1),
  original_filename TEXT,
  storage_path      TEXT,
  file_hash         TEXT,
  ingestion_status  TEXT NOT NULL DEFAULT 'PENDING' CHECK (ingestion_status IN ('PENDING', 'PROCESSING', 'READY', 'FAILED')),
  created_at        INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_policy_versions_policy_version ON policy_versions (policy_id, version_number);
CREATE UNIQUE INDEX IF NOT EXISTS ux_policy_versions_policy_id ON policy_versions (policy_id, id);
CREATE INDEX IF NOT EXISTS ix_policy_versions_status ON policy_versions (ingestion_status);

CREATE TRIGGER IF NOT EXISTS trg_policies_current_version_ready_insert
BEFORE INSERT ON policies
WHEN NEW.current_version_id IS NOT NULL
  AND COALESCE((SELECT ingestion_status FROM policy_versions WHERE id = NEW.current_version_id), '') <> 'READY'
BEGIN
  SELECT RAISE(ABORT, 'policies.current_version_id must reference a READY version');
END;

CREATE TRIGGER IF NOT EXISTS trg_policies_current_version_ready_update
BEFORE UPDATE OF current_version_id ON policies
WHEN NEW.current_version_id IS NOT NULL
  AND COALESCE((SELECT ingestion_status FROM policy_versions WHERE id = NEW.current_version_id), '') <> 'READY'
BEGIN
  SELECT RAISE(ABORT, 'policies.current_version_id must reference a READY version');
END;

CREATE TRIGGER IF NOT EXISTS trg_policy_versions_immutable
BEFORE UPDATE OF id, policy_id, version_number, original_filename, storage_path, file_hash, created_at ON policy_versions
WHEN NEW.id IS NOT OLD.id
  OR NEW.policy_id IS NOT OLD.policy_id
  OR NEW.version_number IS NOT OLD.version_number
  OR NEW.original_filename IS NOT OLD.original_filename
  OR NEW.storage_path IS NOT OLD.storage_path
  OR NEW.file_hash IS NOT OLD.file_hash
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'policy_versions are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_policy_versions_no_delete
BEFORE DELETE ON policy_versions
BEGIN
  SELECT RAISE(ABORT, 'policy_versions cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_policy_versions_current_stays_ready
BEFORE UPDATE OF ingestion_status ON policy_versions
WHEN NEW.ingestion_status <> 'READY'
  AND EXISTS (SELECT 1 FROM policies WHERE current_version_id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'the current version of a policy must remain READY');
END;
