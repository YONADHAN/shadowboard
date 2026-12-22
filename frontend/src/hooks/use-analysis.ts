import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateAnalysisRequest, ListAnalysesParams } from '../contracts/analysis/analysis.contract';
import * as analysisService from '../services/analysis.service';
import { getHttpStatus } from '../lib/utils';

export const analysisQueryKeys = {
  all: ['analyses'] as const,
  lists: () => [...analysisQueryKeys.all, 'list'] as const,
  list: (params: ListAnalysesParams) => [...analysisQueryKeys.lists(), params] as const,
  detail: (analysisId: string) => [...analysisQueryKeys.all, 'detail', analysisId] as const,
};

export function useCreateAnalysisMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: CreateAnalysisRequest) => analysisService.createAnalysis(request),
    onSuccess: async (analysis) => {
      queryClient.setQueryData(analysisQueryKeys.detail(analysis.id), analysis);
      await queryClient.invalidateQueries({ queryKey: analysisQueryKeys.lists() });
    },
  });
}

export function useAnalysis(analysisId: string | undefined) {
  return useQuery({
    queryKey: analysisQueryKeys.detail(analysisId ?? ''),
    queryFn: () => analysisService.getAnalysis(analysisId as string),
    enabled: Boolean(analysisId),
    retry: (failureCount, error) => getHttpStatus(error) !== 404 && failureCount < 2,
  });
}

export function useAnalyses(params: ListAnalysesParams) {
  return useQuery({
    queryKey: analysisQueryKeys.list(params),
    queryFn: () => analysisService.listAnalyses(params),
    placeholderData: keepPreviousData,
  });
}
