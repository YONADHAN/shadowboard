import { Badge } from '../../../components/ui/badge';
import type { AnalysisEvidence, AnalysisViolation } from '../../../contracts/analysis/analysis.contract';

function formatPages(pageStart: number, pageEnd: number): string {
  return pageStart === pageEnd ? `Page ${pageStart}` : `Pages ${pageStart}–${pageEnd}`;
}

export function CitationList({ violations }: { violations: AnalysisViolation[] }) {
  return (
    <ol className="space-y-3" aria-label="Potential violations">
      {violations.map((violation) => (
        <li key={violation.id} className="rounded-lg border border-red-100 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {violation.clauseIdentifier && <Badge tone="danger">{violation.clauseIdentifier}</Badge>}
            <span className="font-medium text-slate-900">
              {violation.policyTitle} · v{violation.policyVersion}
            </span>
            <span className="text-xs text-slate-500">{formatPages(violation.pageStart, violation.pageEnd)}</span>
          </div>
          <blockquote className="mt-3 border-l-4 border-slate-300 pl-3 text-sm italic text-slate-800">{violation.evidence}</blockquote>
          <p className="mt-3 text-sm text-slate-700">{violation.explanation}</p>
        </li>
      ))}
    </ol>
  );
}

export function EvidenceSnapshotList({ evidence }: { evidence: AnalysisEvidence[] }) {
  return (
    <ul className="space-y-2" aria-label="Policy evidence reviewed">
      {evidence.map((item) => (
        <li key={item.key} className="rounded-md border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-700">
            {item.clauseIdentifier ? `${item.clauseIdentifier} · ` : ''}
            {item.policyTitle} · v{item.policyVersion} · {formatPages(item.pageStart, item.pageEnd)}
          </p>
          <p className="mt-1 whitespace-pre-line text-xs text-slate-600">{item.text}</p>
        </li>
      ))}
    </ul>
  );
}
