import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import type { RetrievalResult, RetrievalSearchRequest, RetrievalSearchResponse } from '../contracts/retrieval/retrieval.contract';

export async function searchPolicies(request: RetrievalSearchRequest): Promise<RetrievalResult> {
  const response = await apiClient.post<RetrievalSearchResponse>(API_ENDPOINTS.retrieval.search, request);
  return response.data.data;
}
