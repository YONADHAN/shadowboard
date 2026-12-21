import { Badge } from '../../../components/ui/badge';
import type { IngestionStatus, PolicyStatus } from '../../../contracts/policy/policy.contract';
import { formatEnumLabel } from '../../../lib/utils';

const policyStatusTone = {
  ACTIVE: 'success',
  INACTIVE: 'neutral',
  ARCHIVED: 'warning',
} as const satisfies Record<PolicyStatus, string>;

const ingestionStatusTone = {
  PENDING: 'warning',
  PROCESSING: 'info',
  READY: 'success',
  FAILED: 'danger',
} as const satisfies Record<IngestionStatus, string>;

export function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  return <Badge tone={policyStatusTone[status]}>{formatEnumLabel(status)}</Badge>;
}

export function IngestionStatusBadge({ status }: { status: IngestionStatus }) {
  return <Badge tone={ingestionStatusTone[status]}>{status}</Badge>;
}
