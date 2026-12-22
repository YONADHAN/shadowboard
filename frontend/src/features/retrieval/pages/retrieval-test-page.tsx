import { useState, type FormEvent } from 'react';
import { EmptyState } from '../../../components/common/empty-state';
import { FormAlert } from '../../../components/common/form-alert';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Select } from '../../../components/ui/select';
import { Textarea } from '../../../components/ui/textarea';
import { RETRIEVAL_LIMITS, type GateReason, type RetrievalResult } from '../../../contracts/retrieval/retrieval.contract';
import { useRetrievalSearchMutation } from '../../../hooks/use-retrieval';
import { getApiErrorMessage } from '../../../lib/utils';
import { EvidenceList } from '../components/evidence-list';

const LIMIT_OPTIONS = [5, 8, 10, 20].map((value) => ({ value: String(value), label: `${value} results` }));

const gateReasonLabels: Record<GateReason, string> = {
  NO_RESULTS: 'No published policy text matched the query.',
  STRONG_SEMANTIC_MATCH: 'At least one clause is semantically very close to the query.',
  SEMANTIC_AND_KEYWORD_MATCH: 'Clauses are semantically related and share the query keywords.',
  WEAK_EVIDENCE: 'The closest clauses are not similar enough to be trusted as evidence.',
};

function validateQuery(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed) {
    return 'Enter a description to search for';
  }
  if (trimmed.length < RETRIEVAL_LIMITS.QUERY_MIN_LENGTH) {
    return `Enter at least ${RETRIEVAL_LIMITS.QUERY_MIN_LENGTH} characters`;
  }
  if (trimmed.length > RETRIEVAL_LIMITS.QUERY_MAX_LENGTH) {
    return `Keep the description under ${RETRIEVAL_LIMITS.QUERY_MAX_LENGTH} characters`;
  }
  return null;
}

function RetrievalSummary({ result }: { result: RetrievalResult }) {
  const found = result.status === 'EVIDENCE_FOUND';
  const { metadata } = result;
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4" aria-label="Relevance decision">
      <div className="flex items-center gap-2">
        <Badge tone={found ? 'success' : 'warning'}>{found ? 'Evidence found' : 'Insufficient evidence'}</Badge>
        <span className="text-sm text-slate-700">{gateReasonLabels[metadata.gateReason]}</span>
      </div>
      <p className="text-xs text-slate-500">
        BM25 {metadata.bm25ResultCount} · Vector {metadata.vectorResultCount} · Fused {metadata.fusedResultCount} · Returned{' '}
        {result.results.length} · {metadata.durationMs.toFixed(0)} ms · {metadata.embeddingModel} · RRF k={metadata.rrfK}
      </p>
    </div>
  );
}

export function RetrievalTestPage() {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(String(RETRIEVAL_LIMITS.DEFAULT_LIMIT));
  const [queryError, setQueryError] = useState<string | null>(null);
  const searchMutation = useRetrievalSearchMutation();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searchMutation.isPending) {
      return;
    }
    const error = validateQuery(query);
    setQueryError(error);
    if (error) {
      return;
    }
    searchMutation.mutate({ query: query.trim(), limit: Number(limit) });
  }

  const result = searchMutation.data;

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Retrieval test</h1>
        <p className="mt-1 text-sm text-slate-600">
          Check which policy clauses hybrid search returns for a description, and whether the relevance gate accepts them.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-slate-200 bg-white p-6" noValidate>
        <Textarea
          label="Description or question"
          name="query"
          rows={3}
          placeholder="An employee shared their company password with another employee."
          value={query}
          error={queryError ?? undefined}
          onChange={(event) => {
            setQuery(event.target.value);
            setQueryError(null);
          }}
        />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-40">
            <Select label="Results" name="limit" options={LIMIT_OPTIONS} value={limit} onChange={(event) => setLimit(event.target.value)} />
          </div>
          <Button type="submit" isLoading={searchMutation.isPending}>
            Search policies
          </Button>
        </div>
      </form>

      {searchMutation.isError && <FormAlert>{getApiErrorMessage(searchMutation.error)}</FormAlert>}

      {result && (
        <div className="space-y-4">
          <RetrievalSummary result={result} />
          {result.results.length > 0 ? (
            <EvidenceList results={result.results} />
          ) : (
            <EmptyState
              title="No reliable policy evidence"
              message="The search abstained instead of returning weak matches. Try describing the situation with more detail."
            />
          )}
        </div>
      )}
    </section>
  );
}
