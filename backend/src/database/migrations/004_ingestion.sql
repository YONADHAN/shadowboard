ALTER TABLE policies ADD COLUMN deleted_at INTEGER;

CREATE INDEX IF NOT EXISTS ix_policies_deleted_at ON policies (deleted_at);

CREATE TABLE IF NOT EXISTS ingestion_jobs (
  id                TEXT PRIMARY KEY,
  policy_version_id TEXT NOT NULL REFERENCES policy_versions (id) ON DELETE RESTRICT,
  status            TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
  stage             TEXT NOT NULL DEFAULT 'QUEUED',
  attempts          INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error_message     TEXT,
  worker_id         TEXT,
  heartbeat_at      INTEGER,
  next_run_at       INTEGER NOT NULL,
  page_count        INTEGER,
  empty_page_count  INTEGER,
  chunk_count       INTEGER,
  started_at        INTEGER,
  completed_at      INTEGER,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_ingestion_jobs_version ON ingestion_jobs (policy_version_id);
CREATE INDEX IF NOT EXISTS ix_ingestion_jobs_claim ON ingestion_jobs (status, next_run_at, created_at);

CREATE TABLE IF NOT EXISTS policy_version_pages (
  policy_version_id TEXT NOT NULL REFERENCES policy_versions (id) ON DELETE RESTRICT,
  page_number       INTEGER NOT NULL CHECK (page_number >= 1),
  raw_text          TEXT NOT NULL,
  normalized_text   TEXT NOT NULL,
  PRIMARY KEY (policy_version_id, page_number)
);

CREATE TABLE IF NOT EXISTS policy_chunks (
  id                TEXT PRIMARY KEY,
  policy_id         TEXT NOT NULL,
  policy_version_id TEXT NOT NULL,
  chunk_index       INTEGER NOT NULL CHECK (chunk_index >= 0),
  content           TEXT NOT NULL CHECK (length(trim(content)) > 0),
  section_title     TEXT,
  clause_identifier TEXT,
  page_start        INTEGER NOT NULL CHECK (page_start >= 1),
  page_end          INTEGER NOT NULL CHECK (page_end >= page_start),
  token_count       INTEGER NOT NULL CHECK (token_count >= 1),
  embedding         BLOB NOT NULL,
  embedding_model   TEXT NOT NULL,
  created_at        INTEGER NOT NULL,
  FOREIGN KEY (policy_id, policy_version_id) REFERENCES policy_versions (policy_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_policy_chunks_version_index ON policy_chunks (policy_version_id, chunk_index);
CREATE INDEX IF NOT EXISTS ix_policy_chunks_policy ON policy_chunks (policy_id);

CREATE TRIGGER IF NOT EXISTS trg_policy_chunks_immutable
BEFORE UPDATE ON policy_chunks
BEGIN
  SELECT RAISE(ABORT, 'policy_chunks are immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_policy_chunks_keep_ready
BEFORE DELETE ON policy_chunks
WHEN (SELECT ingestion_status FROM policy_versions WHERE id = OLD.policy_version_id) = 'READY'
BEGIN
  SELECT RAISE(ABORT, 'chunks of a READY version cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_policy_version_pages_keep_ready
BEFORE DELETE ON policy_version_pages
WHEN (SELECT ingestion_status FROM policy_versions WHERE id = OLD.policy_version_id) = 'READY'
BEGIN
  SELECT RAISE(ABORT, 'pages of a READY version cannot be deleted');
END;

CREATE VIRTUAL TABLE IF NOT EXISTS policy_chunks_fts USING fts5 (
  content,
  section_title,
  clause_identifier,
  chunk_id UNINDEXED,
  policy_id UNINDEXED,
  policy_version_id UNINDEXED,
  tokenize = 'porter unicode61'
);

CREATE TABLE IF NOT EXISTS vector_index_metadata (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  model      TEXT NOT NULL,
  dimensions INTEGER NOT NULL CHECK (dimensions > 0),
  created_at INTEGER NOT NULL
);
