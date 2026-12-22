export interface ClauseSegment {
  clauseIdentifier: string | null;
  text: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findClauseStart(content: string, identifier: string): number {
  const match = new RegExp(`(^|[^A-Za-z0-9.-])(${escapeRegExp(identifier)})(?![0-9A-Za-z])`).exec(content);
  return match ? match.index + (match[1]?.length ?? 0) : -1;
}

export function splitIntoClauses(content: string, clauseIdentifier: string | null): ClauseSegment[] {
  const identifiers = [...new Set((clauseIdentifier ?? '').split(',').map((part) => part.trim()).filter(Boolean))];
  const whole: ClauseSegment[] = [{ clauseIdentifier, text: content }];
  if (identifiers.length <= 1) {
    return whole;
  }
  const starts = identifiers.map((identifier) => ({ identifier, start: findClauseStart(content, identifier) }));
  if (starts.some((entry) => entry.start < 0)) {
    return whole;
  }
  starts.sort((left, right) => left.start - right.start);
  const segments = starts.map((entry, index) => ({
    clauseIdentifier: entry.identifier,
    text: content.slice(entry.start, starts[index + 1]?.start ?? content.length).trim(),
  }));
  return segments.every((segment) => segment.text.length > 0) ? segments : whole;
}
