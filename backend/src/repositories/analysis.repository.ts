import type { AnalysisDecisionSource, AnalysisStatus, RiskLevel } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';

export interface AnalysisRow {
  id: string;
  user_id: string;
  query: string;
  status: AnalysisStatus;
  summary: string;
  risk_level: RiskLevel;
  decision_source: AnalysisDecisionSource;
  missing_information: string;
  limitations: string;
  llm_model: string | null;
  prompt_version: string | null;
  created_at: number;
  updated_at: number;
}

export interface AnalysisEvidenceRow {
  id: string;
  analysis_id: string;
  evidence_key: string;
  position: number;
  chunk_id: string | null;
  policy_id: string;
  policy_version_id: string;
  policy_title: string;
  policy_version_number: number;
  section_title: string | null;
  clause_identifier: string | null;
  page_start: number;
  page_end: number;
  evidence_snapshot: string;
  created_at: number;
}

export interface AnalysisViolationRow {
  id: string;
  analysis_id: string;
  evidence_id: string;
  position: number;
  clause_identifier: string | null;
  explanation: string;
  evidence: string;
  created_at: number;
}

export interface AnalysisRecommendationRow {
  id: string;
  analysis_id: string;
  position: number;
  action: string;
  reason: string;
  created_at: number;
}

export interface NewAnalysisRecord {
  analysis: AnalysisRow;
  evidence: AnalysisEvidenceRow[];
  violations: AnalysisViolationRow[];
  recommendations: AnalysisRecommendationRow[];
}

export interface AnalysisListFilters {
  userId: string;
  status?: AnalysisStatus;
  limit: number;
  offset: number;
}

export interface AnalysisListItemRow extends AnalysisRow {
  violation_count: number;
}

export const analysisRepository = {
  insert(record: NewAnalysisRecord): void {
    const db = getDatabase();
    db.prepare(
      `INSERT INTO analyses (id, user_id, query, status, summary, risk_level, decision_source, missing_information, limitations,
                             llm_model, prompt_version, created_at, updated_at)
       VALUES (@id, @user_id, @query, @status, @summary, @risk_level, @decision_source, @missing_information, @limitations,
               @llm_model, @prompt_version, @created_at, @updated_at)`,
    ).run(record.analysis);
    const insertEvidence = db.prepare(
      `INSERT INTO analysis_evidence (id, analysis_id, evidence_key, position, chunk_id, policy_id, policy_version_id, policy_title,
                                      policy_version_number, section_title, clause_identifier, page_start, page_end, evidence_snapshot, created_at)
       VALUES (@id, @analysis_id, @evidence_key, @position, @chunk_id, @policy_id, @policy_version_id, @policy_title,
               @policy_version_number, @section_title, @clause_identifier, @page_start, @page_end, @evidence_snapshot, @created_at)`,
    );
    for (const row of record.evidence) {
      insertEvidence.run(row);
    }
    const insertViolation = db.prepare(
      `INSERT INTO analysis_violations (id, analysis_id, evidence_id, position, clause_identifier, explanation, evidence, created_at)
       VALUES (@id, @analysis_id, @evidence_id, @position, @clause_identifier, @explanation, @evidence, @created_at)`,
    );
    for (const row of record.violations) {
      insertViolation.run(row);
    }
    const insertRecommendation = db.prepare(
      `INSERT INTO analysis_recommendations (id, analysis_id, position, action, reason, created_at)
       VALUES (@id, @analysis_id, @position, @action, @reason, @created_at)`,
    );
    for (const row of record.recommendations) {
      insertRecommendation.run(row);
    }
  },

  findByIdForUser(id: string, userId: string): AnalysisRow | undefined {
    return getDatabase().prepare('SELECT * FROM analyses WHERE id = ? AND user_id = ?').get(id, userId) as AnalysisRow | undefined;
  },

  findEvidence(analysisId: string): AnalysisEvidenceRow[] {
    return getDatabase()
      .prepare('SELECT * FROM analysis_evidence WHERE analysis_id = ? ORDER BY position ASC')
      .all(analysisId) as AnalysisEvidenceRow[];
  },

  findViolations(analysisId: string): AnalysisViolationRow[] {
    return getDatabase()
      .prepare('SELECT * FROM analysis_violations WHERE analysis_id = ? ORDER BY position ASC')
      .all(analysisId) as AnalysisViolationRow[];
  },

  findRecommendations(analysisId: string): AnalysisRecommendationRow[] {
    return getDatabase()
      .prepare('SELECT * FROM analysis_recommendations WHERE analysis_id = ? ORDER BY position ASC')
      .all(analysisId) as AnalysisRecommendationRow[];
  },

  listForUser(filters: AnalysisListFilters): { rows: AnalysisListItemRow[]; total: number } {
    const db = getDatabase();
    const where = filters.status ? 'WHERE a.user_id = @userId AND a.status = @status' : 'WHERE a.user_id = @userId';
    const params = { userId: filters.userId, status: filters.status ?? null, limit: filters.limit, offset: filters.offset };
    const rows = db
      .prepare(
        `SELECT a.*, (SELECT COUNT(*) FROM analysis_violations v WHERE v.analysis_id = a.id) AS violation_count
         FROM analyses a
         ${where}
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT @limit OFFSET @offset`,
      )
      .all(params) as AnalysisListItemRow[];
    const total = (db.prepare(`SELECT COUNT(*) AS total FROM analyses a ${where}`).get(params) as { total: number }).total;
    return { rows, total };
  },
};
