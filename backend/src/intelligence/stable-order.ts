export const STABLE_KEY_SQL = `p.title || char(31) || printf('%010d', v.version_number) || char(31) || printf('%010d', c.chunk_index)`;

export interface StablyKeyed {
  chunkId: string;
  stableKey: string;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function compareStable(left: StablyKeyed, right: StablyKeyed): number {
  return compareText(left.stableKey, right.stableKey) || compareText(left.chunkId, right.chunkId);
}
