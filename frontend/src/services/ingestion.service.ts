import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import type { IngestionJob, IngestionJobResponse } from '../contracts/ingestion/ingestion.contract';

export async function getIngestionJob(jobId: string): Promise<IngestionJob> {
  const response = await apiClient.get<IngestionJobResponse>(API_ENDPOINTS.ingestion.job(jobId));
  return response.data.data;
}

export async function retryIngestionJob(jobId: string): Promise<IngestionJob> {
  const response = await apiClient.post<IngestionJobResponse>(API_ENDPOINTS.ingestion.retry(jobId));
  return response.data.data;
}
