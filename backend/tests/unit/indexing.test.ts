import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase, openDatabase } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/init.js';
import { buildFtsQuery, searchFtsIndex } from '../../src/intelligence/fts-indexer.js';
import { ensureVectorIndex } from '../../src/intelligence/vector-indexer.js';

beforeEach(() => {
  runMigrations(openDatabase(':memory:'));
});

afterAll(() => {
  closeDatabase();
});

describe('buildFtsQuery', () => {
  it('quotes each unique word and joins them with OR', () => {
    expect(buildFtsQuery('Encrypt data, encrypt BACKUPS!')).toBe('"encrypt" OR "data" OR "backups"');
  });

  it('neutralises FTS5 operators and punctuation', () => {
    expect(buildFtsQuery('NEAR(") AND * OR -access')).toBe('"near" OR "access"');
  });

  it('drops stopwords but keeps them when nothing else remains', () => {
    expect(buildFtsQuery('Can employees share their passwords?')).toBe('"employees" OR "share" OR "passwords"');
    expect(buildFtsQuery('what is this')).toBe('"what" OR "is" OR "this"');
  });

  it('returns null when there are no searchable words', () => {
    expect(buildFtsQuery('  ?!*  ')).toBeNull();
  });

  it('returns no matches instead of failing for unsearchable input', () => {
    expect(searchFtsIndex('"*"', 5)).toEqual([]);
  });
});

describe('ensureVectorIndex', () => {
  it('creates the vector table and records the model once', () => {
    ensureVectorIndex('model-a', 8);
    ensureVectorIndex('model-a', 8);

    expect(getDatabase().prepare('SELECT model, dimensions FROM vector_index_metadata').all()).toEqual([{ model: 'model-a', dimensions: 8 }]);
    expect(getDatabase().prepare("SELECT name FROM sqlite_master WHERE name = 'policy_chunk_vectors'").get()).toEqual({
      name: 'policy_chunk_vectors',
    });
  });

  it('refuses to start with a different embedding model or dimension', () => {
    ensureVectorIndex('model-a', 8);
    expect(() => ensureVectorIndex('model-b', 8)).toThrow(/built with model-a/);
    expect(() => ensureVectorIndex('model-a', 16)).toThrow(/8 dimensions/);
  });
});
