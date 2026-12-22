import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase } from '../../src/database/connection.js';
import { retrieveBm25 } from '../../src/intelligence/bm25-retriever.js';
import { policyService } from '../../src/services/policy.service.js';
import {
  EXPENSE_POLICY_PAGES,
  PASSWORD_POLICY_PAGES,
  chunkIdForClause,
  createPublishedPolicy,
  publishNewVersion,
  setPolicyStatus,
  setupRetrievalDatabase,
} from '../helpers/retrieval-fixtures.js';

let adminId: string;

beforeEach(() => {
  adminId = setupRetrievalDatabase();
});

afterAll(() => {
  closeDatabase();
});

describe('retrieveBm25', () => {
  it('ranks the clause that matches the query keywords first', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    await createPublishedPolicy(adminId, 'Financial Compliance Policy', EXPENSE_POLICY_PAGES);

    const matches = retrieveBm25('Can employees share their passwords?', 10);

    expect(matches[0]).toMatchObject({ chunkId: chunkIdForClause(security.versionId, 'SEC-1.1'), rank: 1 });
    expect(matches.map((match) => match.rank)).toEqual(matches.map((_match, index) => index + 1));
  });

  it('matches clause identifiers and section titles', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);

    expect(retrieveBm25('SEC-1.2', 5)[0]?.chunkId).toBe(chunkIdForClause(security.versionId, 'SEC-1.2'));
    expect(retrieveBm25('incident reporting', 5)[0]?.chunkId).toBe(chunkIdForClause(security.versionId, 'SEC-2.1'));
  });

  it('finds partial keyword matches with stemming', async () => {
    const finance = await createPublishedPolicy(adminId, 'Financial Compliance Policy', EXPENSE_POLICY_PAGES);

    const matches = retrieveBm25('approving an expense claim myself', 5);

    expect(matches[0]?.chunkId).toBe(chunkIdForClause(finance.versionId, 'FIN-1.1'));
  });

  it('returns raw FTS5 bm25 scores, where a more negative score is a better match', async () => {
    await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);

    const matches = retrieveBm25('passwords credentials share', 10);

    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((match) => match.score < 0)).toBe(true);
    expect(matches.every((match, index) => index === 0 || match.score >= (matches[index - 1]?.score ?? -Infinity))).toBe(true);
  });

  it('respects the result limit', async () => {
    await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    expect(retrieveBm25('security email remote incidents passwords', 2)).toHaveLength(2);
  });

  it('returns nothing for empty or punctuation-only queries', async () => {
    await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    expect(retrieveBm25('', 5)).toEqual([]);
    expect(retrieveBm25('?!*"', 5)).toEqual([]);
  });

  it('excludes deleted, inactive and archived policies', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    const finance = await createPublishedPolicy(adminId, 'Financial Compliance Policy', EXPENSE_POLICY_PAGES);

    setPolicyStatus(security.policyId, 'INACTIVE');
    expect(retrieveBm25('passwords', 5)).toEqual([]);
    setPolicyStatus(security.policyId, 'ARCHIVED');
    expect(retrieveBm25('passwords', 5)).toEqual([]);

    policyService.deletePolicy(finance.policyId, adminId);
    expect(retrieveBm25('expense receipts', 5)).toEqual([]);
  });

  it('only searches the current version of a policy', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    const newVersionId = await publishNewVersion(adminId, security.policyId, [
      ['1. Account Security', 'SEC-9.1 Hardware security keys replace passwords for every account.'],
    ]);

    const matches = retrieveBm25('passwords', 10);

    expect(matches.map((match) => match.chunkId)).toEqual([chunkIdForClause(newVersionId, 'SEC-9.1')]);
  });

  it('never returns chunks of versions that are not published', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    policyService.createVersion(security.policyId, { original_filename: null, storage_path: null, file_hash: null }, adminId);

    const matches = retrieveBm25('passwords', 10);

    expect(matches.every((match) => match.chunkId === chunkIdForClause(security.versionId, 'SEC-1.1'))).toBe(true);
  });
});
