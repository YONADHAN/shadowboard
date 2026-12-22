CREATE TABLE IF NOT EXISTS analyses (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  query               TEXT NOT NULL CHECK (length(trim(query)) > 0),
  status              TEXT NOT NULL CHECK (status IN ('ANALYSIS_COMPLETED', 'POTENTIAL_VIOLATION', 'INSUFFICIENT_INFORMATION', 'NO_POLICY_VIOLATION_IDENTIFIED')),
  summary             TEXT NOT NULL,
  risk_level          TEXT NOT NULL CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNDETERMINED')),
  decision_source     TEXT NOT NULL CHECK (decision_source IN ('LLM', 'RETRIEVAL_GATE')),
  missing_information TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(missing_information) AND json_type(missing_information) = 'array'),
  limitations         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(limitations) AND json_type(limitations) = 'array'),
  llm_model           TEXT,
  prompt_version      TEXT,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_analyses_user_created ON analyses (user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_analyses_user_status_created ON analyses (user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS analysis_evidence (
  id                     TEXT PRIMARY KEY,
  analysis_id            TEXT NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
  evidence_key           TEXT NOT NULL,
  position               INTEGER NOT NULL CHECK (position >= 0),
  chunk_id               TEXT REFERENCES policy_chunks (id) ON DELETE SET NULL,
  policy_id              TEXT NOT NULL REFERENCES policies (id) ON DELETE RESTRICT,
  policy_version_id      TEXT NOT NULL REFERENCES policy_versions (id) ON DELETE RESTRICT,
  policy_title           TEXT NOT NULL,
  policy_version_number  INTEGER NOT NULL CHECK (policy_version_number >= 1),
  section_title          TEXT,
  clause_identifier      TEXT,
  page_start             INTEGER NOT NULL CHECK (page_start >= 1),
  page_end               INTEGER NOT NULL CHECK (page_end >= page_start),
  evidence_snapshot      TEXT NOT NULL CHECK (length(trim(evidence_snapshot)) > 0),
  created_at             INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_analysis_evidence_key ON analysis_evidence (analysis_id, evidence_key);
CREATE INDEX IF NOT EXISTS ix_analysis_evidence_analysis ON analysis_evidence (analysis_id, position);
CREATE INDEX IF NOT EXISTS ix_analysis_evidence_policy_version ON analysis_evidence (policy_version_id);
CREATE INDEX IF NOT EXISTS ix_analysis_evidence_chunk ON analysis_evidence (chunk_id);

CREATE TABLE IF NOT EXISTS analysis_violations (
  id                 TEXT PRIMARY KEY,
  analysis_id        TEXT NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
  evidence_id        TEXT NOT NULL REFERENCES analysis_evidence (id) ON DELETE CASCADE,
  position           INTEGER NOT NULL CHECK (position >= 0),
  clause_identifier  TEXT,
  explanation        TEXT NOT NULL CHECK (length(trim(explanation)) > 0),
  evidence           TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  created_at         INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_analysis_violations_analysis ON analysis_violations (analysis_id, position);
CREATE INDEX IF NOT EXISTS ix_analysis_violations_evidence ON analysis_violations (evidence_id);

CREATE TABLE IF NOT EXISTS analysis_recommendations (
  id           TEXT PRIMARY KEY,
  analysis_id  TEXT NOT NULL REFERENCES analyses (id) ON DELETE CASCADE,
  position     INTEGER NOT NULL CHECK (position >= 0),
  action       TEXT NOT NULL CHECK (length(trim(action)) > 0),
  reason       TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_analysis_recommendations_analysis ON analysis_recommendations (analysis_id, position);
