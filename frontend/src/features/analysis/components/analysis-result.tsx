import type { ReactNode } from 'react';
import type { AnalysisDetail } from '../../../contracts/analysis/analysis.contract';
import { formatDateTime } from '../../../lib/utils';
import { CitationList, EvidenceSnapshotList } from './citation-list';
import { AnalysisStatusBadge, RiskIndicator } from './risk-indicator';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function BulletList({ items, label }: { items: string[]; label: string }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700" aria-label={label}>
      {items.map((item, index) => (
        <li key={`${index}-${item}`}>{item}</li>
      ))}
    </ul>
  );
}

export function AnalysisResult({ analysis }: { analysis: AnalysisDetail }) {
  return (
    <article className="space-y-6 rounded-lg border border-slate-200 bg-white p-6" aria-label="Analysis result">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <AnalysisStatusBadge status={analysis.status} />
          <RiskIndicator riskLevel={analysis.riskLevel} />
        </div>
        <p className="text-xs text-slate-500">
          {formatDateTime(analysis.createdAt)}
          {analysis.decisionSource === 'RETRIEVAL_GATE' ? ' · Decided by policy search, no AI assessment was made' : analysis.model ? ` · ${analysis.model}` : ''}
        </p>
      </header>

      <Section title="Summary">
        <p className="text-sm text-slate-800">{analysis.summary}</p>
      </Section>

      <Section title="Reported description">
        <p className="whitespace-pre-line rounded-md bg-slate-50 p-3 text-sm text-slate-700">{analysis.query}</p>
      </Section>

      {analysis.violations.length > 0 && (
        <Section title="Potential violations">
          <CitationList violations={analysis.violations} />
        </Section>
      )}

      {analysis.recommendedActions.length > 0 && (
        <Section title="Recommended actions">
          <ol className="space-y-2 text-sm" aria-label="Recommended actions">
            {analysis.recommendedActions.map((item, index) => (
              <li key={`${index}-${item.action}`}>
                <p className="font-medium text-slate-900">{item.action}</p>
                <p className="text-slate-600">{item.reason}</p>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {analysis.missingInformation.length > 0 && (
        <Section title="Missing information">
          <BulletList items={analysis.missingInformation} label="Missing information" />
        </Section>
      )}

      {analysis.limitations.length > 0 && (
        <Section title="Limitations">
          <BulletList items={analysis.limitations} label="Limitations" />
        </Section>
      )}

      {analysis.evidence.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-slate-900">Policy evidence reviewed ({analysis.evidence.length})</summary>
          <div className="mt-2">
            <EvidenceSnapshotList evidence={analysis.evidence} />
          </div>
        </details>
      )}

      <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">
        This analysis treats the description as an allegation and is based only on the policy text shown. It is not legal advice or a disciplinary
        decision.
      </p>
    </article>
  );
}
