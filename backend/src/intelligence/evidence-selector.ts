import { EVIDENCE_SELECTION } from '../config/constants.js';
import { estimateTokenCount } from './chunker.js';
import { tokenize } from './query-terms.js';

export interface SelectableEvidence {
  chunkId: string;
  policyVersionId: string;
  clauseIdentifier: string | null;
  content: string;
}

export interface SelectionOptions {
  maxItems: number;
  tokenBudget: number;
  nearDuplicateSimilarity: number;
}

export type SkipReason = 'DUPLICATE_CLAUSE' | 'NEAR_DUPLICATE' | 'TOKEN_BUDGET' | 'MAX_ITEMS';

export interface SelectionResult<T extends SelectableEvidence> {
  selected: Array<T & { evidenceId: string; tokenCount: number }>;
  skipped: Array<{ chunkId: string; reason: SkipReason }>;
  totalTokens: number;
}

const DEFAULT_OPTIONS: SelectionOptions = {
  maxItems: EVIDENCE_SELECTION.MAX_ITEMS,
  tokenBudget: EVIDENCE_SELECTION.TOKEN_BUDGET,
  nearDuplicateSimilarity: EVIDENCE_SELECTION.NEAR_DUPLICATE_SIMILARITY,
};

export function textSimilarity(left: string, right: string): number {
  const leftWords = new Set(tokenize(left));
  const rightWords = new Set(tokenize(right));
  if (leftWords.size === 0 && rightWords.size === 0) {
    return 1;
  }
  let shared = 0;
  for (const word of leftWords) {
    if (rightWords.has(word)) {
      shared += 1;
    }
  }
  return shared / (leftWords.size + rightWords.size - shared);
}

function clauseKey(candidate: SelectableEvidence): string | null {
  return candidate.clauseIdentifier ? `${candidate.policyVersionId}|${candidate.clauseIdentifier}` : null;
}

export function selectEvidence<T extends SelectableEvidence>(candidates: T[], options: SelectionOptions = DEFAULT_OPTIONS): SelectionResult<T> {
  const selected: Array<T & { evidenceId: string; tokenCount: number }> = [];
  const skipped: Array<{ chunkId: string; reason: SkipReason }> = [];
  const seenClauses = new Set<string>();
  let totalTokens = 0;

  for (const candidate of candidates) {
    const key = clauseKey(candidate);
    const tokenCount = estimateTokenCount(candidate.content);
    if (selected.length >= options.maxItems) {
      skipped.push({ chunkId: candidate.chunkId, reason: 'MAX_ITEMS' });
    } else if (key && seenClauses.has(key)) {
      skipped.push({ chunkId: candidate.chunkId, reason: 'DUPLICATE_CLAUSE' });
    } else if (selected.some((existing) => textSimilarity(existing.content, candidate.content) >= options.nearDuplicateSimilarity)) {
      skipped.push({ chunkId: candidate.chunkId, reason: 'NEAR_DUPLICATE' });
    } else if (totalTokens + tokenCount > options.tokenBudget) {
      skipped.push({ chunkId: candidate.chunkId, reason: 'TOKEN_BUDGET' });
    } else {
      if (key) {
        seenClauses.add(key);
      }
      totalTokens += tokenCount;
      selected.push({ ...candidate, evidenceId: `E${selected.length + 1}`, tokenCount });
    }
  }

  return { selected, skipped, totalTokens };
}
