import { ANALYSIS_LIMITS, type AnalysisStatus } from '../../contracts/analysis/analysis.contract';

export const statusLabels: Record<AnalysisStatus, string> = {
  POTENTIAL_VIOLATION: 'Potential violation',
  NO_POLICY_VIOLATION_IDENTIFIED: 'No policy violation identified',
  INSUFFICIENT_INFORMATION: 'Insufficient information',
  ANALYSIS_COMPLETED: 'Analysis completed',
};

export function normalizeDescription(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function validateDescription(value: string): string | null {
  const normalized = normalizeDescription(value);
  if (!normalized) {
    return 'Describe the incident or question';
  }
  if (normalized.length < ANALYSIS_LIMITS.QUERY_MIN_LENGTH) {
    return `Enter at least ${ANALYSIS_LIMITS.QUERY_MIN_LENGTH} characters`;
  }
  if (normalized.length > ANALYSIS_LIMITS.QUERY_MAX_LENGTH) {
    return `Keep the description under ${ANALYSIS_LIMITS.QUERY_MAX_LENGTH} characters`;
  }
  if (!/[\p{L}\p{N}]/u.test(normalized)) {
    return 'The description must contain letters or numbers';
  }
  return null;
}
