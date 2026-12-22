import type { ApiSuccessResponse } from '../common/api-response';
import type { PaginationMeta } from '../policy/policy.contract';

export const ANALYSIS_LIMITS = {
  QUERY_MIN_LENGTH: 10,
  QUERY_MAX_LENGTH: 2000,
  DEFAULT_PAGE_SIZE: 10,
} as const;

export const ANALYSIS_STATUSES = ['ANALYSIS_COMPLETED', 'POTENTIAL_VIOLATION', 'INSUFFICIENT_INFORMATION', 'NO_POLICY_VIOLATION_IDENTIFIED'] as const;
export type AnalysisStatus = (typeof ANALYSIS_STATUSES)[number];

export const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNDETERMINED'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export type AnalysisDecisionSource = 'LLM' | 'RETRIEVAL_GATE';

export interface CreateAnalysisRequest {
  query: string;
}

export interface AnalysisViolation {
  id: string;
  evidenceKey: string;
  clauseIdentifier: string | null;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersion: number;
  pageStart: number;
  pageEnd: number;
  explanation: string;
  evidence: string;
}

export interface AnalysisEvidence {
  key: string;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersion: number;
  sectionTitle: string | null;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  text: string;
}

export interface RecommendedAction {
  action: string;
  reason: string;
}

export interface AnalysisDetail {
  id: string;
  query: string;
  status: AnalysisStatus;
  riskLevel: RiskLevel;
  summary: string;
  decisionSource: AnalysisDecisionSource;
  model: string | null;
  promptVersion: string | null;
  violations: AnalysisViolation[];
  recommendedActions: RecommendedAction[];
  missingInformation: string[];
  limitations: string[];
  evidence: AnalysisEvidence[];
  createdAt: string;
  updatedAt: string;
}

export interface AnalysisListItem {
  id: string;
  queryPreview: string;
  status: AnalysisStatus;
  riskLevel: RiskLevel;
  summary: string;
  violationCount: number;
  decisionSource: AnalysisDecisionSource;
  createdAt: string;
}

export interface AnalysisListData {
  items: AnalysisListItem[];
  pagination: PaginationMeta;
}

export interface ListAnalysesParams {
  page?: number;
  limit?: number;
  status?: AnalysisStatus | '';
}

export type AnalysisDetailResponse = ApiSuccessResponse<AnalysisDetail>;
export type AnalysisListResponse = ApiSuccessResponse<AnalysisListData>;
