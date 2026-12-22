import { EmptyState } from '../../../components/common/empty-state';
import { Badge } from '../../../components/ui/badge';
import type { PolicyChunk } from '../../../contracts/policy/policy.contract';

function pageLabel(chunk: PolicyChunk): string {
  return chunk.pageStart === chunk.pageEnd ? `Page ${chunk.pageStart}` : `Pages ${chunk.pageStart}–${chunk.pageEnd}`;
}

export function ChunkList({ chunks }: { chunks: PolicyChunk[] }) {
  if (chunks.length === 0) {
    return <EmptyState title="No chunks" message="Chunks appear here after the document has been processed successfully." />;
  }

  return (
    <ol className="space-y-3" aria-label="Chunks">
      {chunks.map((chunk) => (
        <li key={chunk.id} className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono text-slate-400">#{chunk.chunkIndex}</span>
            {chunk.clauseIdentifier && <Badge tone="info">{chunk.clauseIdentifier}</Badge>}
            {chunk.sectionTitle && <span className="font-medium text-slate-700">{chunk.sectionTitle}</span>}
            <span>{pageLabel(chunk)}</span>
            <span>~{chunk.tokenCount} tokens</span>
          </div>
          <p className="mt-2 whitespace-pre-line text-sm text-slate-800">{chunk.content}</p>
        </li>
      ))}
    </ol>
  );
}
