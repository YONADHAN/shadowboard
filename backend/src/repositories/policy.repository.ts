import type { IngestionStatus, PolicyStatus } from '../config/constants.js';
import { getDatabase } from '../database/connection.js';
import type { PolicyRow } from '../database/schema.js';

export interface CreatePolicyInput {
  id: string;
  title: string;
  description: string | null;
  category: string;
  status: PolicyStatus;
  createdBy: string;
  now: number;
}

export interface PolicyListFilters {
  search?: string;
  category?: string;
  status?: PolicyStatus;
}

export interface PolicyWithRelationsRow extends PolicyRow {
  creator_name: string | null;
  cv_id: string | null;
  cv_version_number: number | null;
  cv_original_filename: string | null;
  cv_storage_path: string | null;
  cv_file_hash: string | null;
  cv_ingestion_status: IngestionStatus | null;
  cv_created_at: number | null;
}

const SELECT_WITH_RELATIONS = `
  SELECT p.*,
         u.name               AS creator_name,
         cv.id                AS cv_id,
         cv.version_number    AS cv_version_number,
         cv.original_filename AS cv_original_filename,
         cv.storage_path      AS cv_storage_path,
         cv.file_hash         AS cv_file_hash,
         cv.ingestion_status  AS cv_ingestion_status,
         cv.created_at        AS cv_created_at
  FROM policies p
  LEFT JOIN users u ON u.id = p.created_by
  LEFT JOIN policy_versions cv ON cv.id = p.current_version_id AND cv.policy_id = p.id
`;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export interface UpdatePolicyFields {
  title?: string;
  description?: string | null;
  category?: string;
}

function buildWhere(filters: PolicyListFilters): { clause: string; params: Record<string, string> } {
  const conditions: string[] = ['p.deleted_at IS NULL'];
  const params: Record<string, string> = {};
  if (filters.search) {
    conditions.push("p.title LIKE @search ESCAPE '\\'");
    params.search = `%${escapeLike(filters.search)}%`;
  }
  if (filters.category) {
    conditions.push('p.category = @category');
    params.category = filters.category;
  }
  if (filters.status) {
    conditions.push('p.status = @status');
    params.status = filters.status;
  }
  return { clause: `WHERE ${conditions.join(' AND ')}`, params };
}

export const policyRepository = {
  create(input: CreatePolicyInput): void {
    getDatabase()
      .prepare(
        `INSERT INTO policies (id, title, description, category, status, current_version_id, created_by, created_at, updated_at)
         VALUES (@id, @title, @description, @category, @status, NULL, @createdBy, @now, @now)`,
      )
      .run(input);
  },

  findById(id: string): PolicyRow | undefined {
    return getDatabase().prepare('SELECT * FROM policies WHERE id = ?').get(id) as PolicyRow | undefined;
  },

  exists(id: string): boolean {
    return getDatabase().prepare('SELECT 1 FROM policies WHERE id = ? AND deleted_at IS NULL').get(id) !== undefined;
  },

  findWithRelationsById(id: string): PolicyWithRelationsRow | undefined {
    return getDatabase().prepare(`${SELECT_WITH_RELATIONS} WHERE p.id = ? AND p.deleted_at IS NULL`).get(id) as
      | PolicyWithRelationsRow
      | undefined;
  },

  update(id: string, fields: UpdatePolicyFields, now: number): boolean {
    const assignments: string[] = [];
    const params: Record<string, string | number | null> = { id, now };
    if (fields.title !== undefined) {
      assignments.push('title = @title');
      params.title = fields.title;
    }
    if (fields.description !== undefined) {
      assignments.push('description = @description');
      params.description = fields.description;
    }
    if (fields.category !== undefined) {
      assignments.push('category = @category');
      params.category = fields.category;
    }
    assignments.push('updated_at = @now');
    const result = getDatabase()
      .prepare(`UPDATE policies SET ${assignments.join(', ')} WHERE id = @id AND deleted_at IS NULL`)
      .run(params);
    return result.changes === 1;
  },

  softDelete(id: string, now: number): boolean {
    const result = getDatabase()
      .prepare('UPDATE policies SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
      .run(now, now, id);
    return result.changes === 1;
  },

  list(filters: PolicyListFilters, limit: number, offset: number): PolicyWithRelationsRow[] {
    const { clause, params } = buildWhere(filters);
    return getDatabase()
      .prepare(`${SELECT_WITH_RELATIONS} ${clause} ORDER BY p.created_at DESC, p.rowid DESC LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit, offset }) as PolicyWithRelationsRow[];
  },

  count(filters: PolicyListFilters): number {
    const { clause, params } = buildWhere(filters);
    const row = getDatabase().prepare(`SELECT COUNT(*) AS total FROM policies p ${clause}`).get(params) as { total: number };
    return row.total;
  },

  setCurrentVersion(policyId: string, versionId: string | null, now: number): boolean {
    const result = getDatabase()
      .prepare('UPDATE policies SET current_version_id = ?, updated_at = ? WHERE id = ?')
      .run(versionId, now, policyId);
    return result.changes === 1;
  },

  touch(policyId: string, now: number): void {
    getDatabase().prepare('UPDATE policies SET updated_at = ? WHERE id = ?').run(now, policyId);
  },
};
