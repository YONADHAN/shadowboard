import type { UserRole } from '../contracts/auth/auth.contract';

export const PATHS = {
  root: '/',
  login: '/login',
  register: '/register',
  verifyEmail: '/verify-email',
  dashboard: '/dashboard',
  admin: '/admin',
} as const;

export function homePathForRole(role: UserRole): string {
  return role === 'ADMIN' ? PATHS.admin : PATHS.dashboard;
}
