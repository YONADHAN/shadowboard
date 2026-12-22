import type { UserRole } from '../contracts/auth/auth.contract';

export const PATHS = {
  root: '/',
  login: '/login',
  register: '/register',
  verifyEmail: '/verify-email',
  dashboard: '/dashboard',
  admin: '/admin',
  adminPolicies: '/admin/policies',
  adminPolicyDetails: '/admin/policies/:policyId',
  adminPolicyVersion: '/admin/policies/:policyId/versions/:versionId',
  adminRetrieval: '/admin/retrieval',
  analysis: '/analysis',
  analysisHistory: '/analysis/history',
  analysisDetail: '/analysis/:analysisId',
} as const;

export function homePathForRole(role: UserRole): string {
  return role === 'ADMIN' ? PATHS.admin : PATHS.dashboard;
}

export function policyDetailsPath(policyId: string): string {
  return `${PATHS.adminPolicies}/${encodeURIComponent(policyId)}`;
}

export function policyVersionPath(policyId: string, versionId: string): string {
  return `${policyDetailsPath(policyId)}/versions/${encodeURIComponent(versionId)}`;
}

export function analysisDetailPath(analysisId: string): string {
  return `${PATHS.analysis}/${encodeURIComponent(analysisId)}`;
}
