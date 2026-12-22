import { Badge } from '../../../components/ui/badge';
import type { AnalysisStatus, RiskLevel } from '../../../contracts/analysis/analysis.contract';
import { statusLabels } from '../analysis-format';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const riskTones: Record<RiskLevel, Tone> = {
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger',
  UNDETERMINED: 'neutral',
};

const riskLabels: Record<RiskLevel, string> = {
  LOW: 'Low risk',
  MEDIUM: 'Medium risk',
  HIGH: 'High risk',
  CRITICAL: 'Critical risk',
  UNDETERMINED: 'Risk undetermined',
};

const statusTones: Record<AnalysisStatus, Tone> = {
  POTENTIAL_VIOLATION: 'danger',
  NO_POLICY_VIOLATION_IDENTIFIED: 'success',
  INSUFFICIENT_INFORMATION: 'warning',
  ANALYSIS_COMPLETED: 'info',
};

export function RiskIndicator({ riskLevel }: { riskLevel: RiskLevel }) {
  return <Badge tone={riskTones[riskLevel]}>{riskLabels[riskLevel]}</Badge>;
}

export function AnalysisStatusBadge({ status }: { status: AnalysisStatus }) {
  return <Badge tone={statusTones[status]}>{statusLabels[status]}</Badge>;
}
