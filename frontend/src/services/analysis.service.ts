import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import type {
  AnalysisDetail,
  AnalysisDetailResponse,
  AnalysisListData,
  AnalysisListResponse,
  CreateAnalysisRequest,
  ListAnalysesParams,
} from '../contracts/analysis/analysis.contract';

export async function createAnalysis(request: CreateAnalysisRequest): Promise<AnalysisDetail> {
  const response = await apiClient.post<AnalysisDetailResponse>(API_ENDPOINTS.analysis.create, request);
  return response.data.data;
}

export async function getAnalysis(analysisId: string): Promise<AnalysisDetail> {
  const response = await apiClient.get<AnalysisDetailResponse>(API_ENDPOINTS.analysis.detail(analysisId));
  return response.data.data;
}

export async function listAnalyses(params: ListAnalysesParams): Promise<AnalysisListData> {
  const query = {
    page: params.page,
    limit: params.limit,
    status: params.status ? params.status : undefined,
  };
  const response = await apiClient.get<AnalysisListResponse>(API_ENDPOINTS.analysis.list, { params: query });
  return response.data.data;
}
