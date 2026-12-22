import { getDatabase } from '../database/connection.js';

export interface NewPolicyVersionPage {
  policyVersionId: string;
  pageNumber: number;
  rawText: string;
  normalizedText: string;
}

export const policyVersionPageRepository = {
  insert(page: NewPolicyVersionPage): void {
    getDatabase()
      .prepare(
        `INSERT INTO policy_version_pages (policy_version_id, page_number, raw_text, normalized_text)
         VALUES (@policyVersionId, @pageNumber, @rawText, @normalizedText)`,
      )
      .run(page);
  },

  deleteForVersion(policyVersionId: string): number {
    return getDatabase().prepare('DELETE FROM policy_version_pages WHERE policy_version_id = ?').run(policyVersionId).changes;
  },

  countForVersion(policyVersionId: string): number {
    const row = getDatabase()
      .prepare('SELECT COUNT(*) AS total FROM policy_version_pages WHERE policy_version_id = ?')
      .get(policyVersionId) as { total: number };
    return row.total;
  },
};
