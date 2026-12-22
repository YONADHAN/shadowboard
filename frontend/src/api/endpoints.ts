export const API_ENDPOINTS = {
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    verifyEmail: '/auth/verify-email',
    resendVerification: '/auth/resend-verification',
    refresh: '/auth/refresh',
    logout: '/auth/logout',
    logoutAll: '/auth/logout-all',
    me: '/auth/me',
  },
  policies: {
    list: '/policies',
    create: '/policies',
    detail: (policyId: string) => `/policies/${encodeURIComponent(policyId)}`,
    versions: (policyId: string) => `/policies/${encodeURIComponent(policyId)}/versions`,
    uploadVersion: (policyId: string) => `/policies/${encodeURIComponent(policyId)}/versions/upload`,
    versionDetail: (policyId: string, versionId: string) =>
      `/policies/${encodeURIComponent(policyId)}/versions/${encodeURIComponent(versionId)}`,
    versionChunks: (policyId: string, versionId: string) =>
      `/policies/${encodeURIComponent(policyId)}/versions/${encodeURIComponent(versionId)}/chunks`,
  },
  retrieval: {
    search: '/retrieval/search',
  },
  analysis: {
    create: '/analysis',
    list: '/analysis',
    detail: (analysisId: string) => `/analysis/${encodeURIComponent(analysisId)}`,
  },
  ingestion: {
    job: (jobId: string) => `/ingestion/${encodeURIComponent(jobId)}`,
    retry: (jobId: string) => `/ingestion/${encodeURIComponent(jobId)}/retry`,
  },
  system: {
    health: '/system/health',
    adminOverview: '/system/admin/overview',
  },
} as const;
