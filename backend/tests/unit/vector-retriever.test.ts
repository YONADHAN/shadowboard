import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase } from '../../src/database/connection.js';
import { createHashEmbedding, embedder } from '../../src/intelligence/embedder.js';
import { VectorRetrievalError, embedQuery, retrieveVectors } from '../../src/intelligence/vector-retriever.js';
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

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  closeDatabase();
});

async function rejection(promise: Promise<unknown>): Promise<VectorRetrievalError> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(VectorRetrievalError);
  return error as VectorRetrievalError;
}

describe('embedQuery', () => {
  it('embeds the query with the configured model and dimensions', async () => {
    const embedding = await embedQuery('Can employees share passwords?');
    expect(embedding).toHaveLength(384);
    expect(Array.from(embedding)).toEqual(Array.from(createHashEmbedding('Can employees share passwords?', 384)));
  });

  it('reports embedding failures explicitly', async () => {
    vi.spyOn(embedder, 'embedTexts').mockRejectedValue(new Error('model offline'));
    const error = await rejection(embedQuery('passwords'));
    expect(error.reason).toBe('EMBEDDING_FAILED');
  });

  it('rejects embeddings with the wrong number of dimensions', async () => {
    vi.spyOn(embedder, 'embedTexts').mockResolvedValue([new Float32Array(10)]);
    const error = await rejection(embedQuery('passwords'));
    expect(error.reason).toBe('DIMENSION_MISMATCH');
  });
});

describe('retrieveVectors', () => {
  it('maps the nearest vectors to their chunks with ranks and cosine distances', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    await createPublishedPolicy(adminId, 'Financial Compliance Policy', EXPENSE_POLICY_PAGES);
    const clauseText = PASSWORD_POLICY_PAGES[0]?.[2] ?? '';

    const matches = retrieveVectors(await embedQuery(`1. Account Security\n${clauseText}`), 3);

    expect(matches[0]).toMatchObject({ chunkId: chunkIdForClause(security.versionId, 'SEC-1.1'), rank: 1 });
    expect(matches[0]?.distance).toBeCloseTo(0, 5);
    expect(matches.map((match) => match.rank)).toEqual([1, 2, 3]);
    expect(matches.every((match, index) => index === 0 || match.distance >= (matches[index - 1]?.distance ?? 0))).toBe(true);
  });

  it('rejects a query vector with the wrong dimensions', () => {
    expect(() => retrieveVectors(new Float32Array(12), 5)).toThrow(VectorRetrievalError);
  });

  it('applies the same eligibility rules as keyword search', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    const finance = await createPublishedPolicy(adminId, 'Financial Compliance Policy', EXPENSE_POLICY_PAGES);
    const query = await embedQuery('passwords expense receipts');
    const securityChunk = chunkIdForClause(security.versionId, 'SEC-1.1');
    const financeChunk = chunkIdForClause(finance.versionId, 'FIN-1.1');

    setPolicyStatus(security.policyId, 'ARCHIVED');
    policyService.deletePolicy(finance.policyId, adminId);

    const ids = retrieveVectors(query, 10).map((match) => match.chunkId);
    expect(ids).not.toContain(securityChunk);
    expect(ids).not.toContain(financeChunk);
    expect(ids).toEqual([]);
  });

  it('only returns chunks of the current version', async () => {
    const security = await createPublishedPolicy(adminId, 'Information Security Policy', PASSWORD_POLICY_PAGES);
    const newVersionId = await publishNewVersion(adminId, security.policyId, [
      ['1. Account Security', 'SEC-9.1 Hardware security keys replace passwords for every account.'],
    ]);

    const matches = retrieveVectors(await embedQuery('passwords'), 10);

    expect(matches.map((match) => match.chunkId)).toEqual([chunkIdForClause(newVersionId, 'SEC-9.1')]);
  });
});
