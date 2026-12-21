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
  },
  system: {
    health: '/system/health',
    adminOverview: '/system/admin/overview',
  },
} as const;
