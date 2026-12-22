import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/badge';
import type { RetrievalEvidence } from '../../../contracts/retrieval/retrieval.contract';
import { policyVersionPath } from '../../../routes/paths';

function formatPages(evidence: RetrievalEvidence): string {
  return evidence.pageStart === evidence.pageEnd ? `Page ${evidence.pageStart}` : `Pages ${evidence.pageStart}–${evidence.pageEnd}`;
}

function formatRank(rank: number | null, detail: string | null): string {
  return rank === null ? 'not found' : `#${rank}${detail ? ` (${detail})` : ''}`;
}

export function EvidenceList({ results }: { results: RetrievalEvidence[] }) {
  return (
    <ol className="space-y-3" aria-label="Retrieved clauses">
      {results.map((evidence, index) => (
        <li key={evidence.chunkId} className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono text-xs text-slate-400">{index + 1}</span>
            {evidence.clauseIdentifier && <Badge tone="info">{evidence.clauseIdentifier}</Badge>}
            <Link
              to={policyVersionPath(evidence.policyId, evidence.policyVersionId)}
              className="font-medium text-slate-900 hover:underline"
            >
              {evidence.policyTitle} · v{evidence.policyVersionNumber}
            </Link>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {evidence.sectionTitle ?? 'No section'} · {formatPages(evidence)}
          </p>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{evidence.content}</p>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
            <div>
              <dt className="text-slate-500">BM25 rank</dt>
              <dd className="text-slate-900">{formatRank(evidence.bm25Rank, evidence.bm25Score === null ? null : evidence.bm25Score.toFixed(2))}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Vector rank</dt>
              <dd className="text-slate-900">
                {formatRank(evidence.vectorRank, evidence.vectorDistance === null ? null : `distance ${evidence.vectorDistance.toFixed(3)}`)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">RRF score</dt>
              <dd className="text-slate-900">{evidence.rrfScore.toFixed(4)}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ol>
  );
}
