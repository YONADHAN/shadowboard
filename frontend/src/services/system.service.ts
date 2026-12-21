import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import type { AdminOverviewData, AdminOverviewResponse } from '../contracts/system/system.contract';

export async function getAdminOverview(): Promise<AdminOverviewData> {
  const response = await apiClient.get<AdminOverviewResponse>(API_ENDPOINTS.system.adminOverview);
  return response.data.data;
}
