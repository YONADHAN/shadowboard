import type { ApiSuccessResponse } from '../common/api-response';

export interface AdminOverviewData {
  users: {
    total: number;
    admins: number;
    verified: number;
    active: number;
  };
}

export type AdminOverviewResponse = ApiSuccessResponse<AdminOverviewData>;
