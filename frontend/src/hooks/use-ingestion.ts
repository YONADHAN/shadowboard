import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  ACTIVE_INGESTION_JOB_STATUSES,
  INGESTION_POLL_INTERVAL_MS,
  type IngestionJobStatus,
} from '../contracts/ingestion/ingestion.contract';
import * as ingestionService from '../services/ingestion.service';
import { policyQueryKeys } from './use-policies';

export const ingestionQueryKeys = {
  all: ['ingestion'] as const,
  job: (jobId: string) => [...ingestionQueryKeys.all, jobId] as const,
};

export function isActiveIngestionStatus(status: IngestionJobStatus | undefined): boolean {
  return status !== undefined && ACTIVE_INGESTION_JOB_STATUSES.includes(status);
}

export function useIngestionJob(jobId: string | undefined, policyId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ingestionQueryKeys.job(jobId ?? ''),
    queryFn: () => ingestionService.getIngestionJob(jobId as string),
    enabled: Boolean(jobId),
    refetchInterval: (current) => (isActiveIngestionStatus(current.state.data?.status) ? INGESTION_POLL_INTERVAL_MS : false),
  });
  const status = query.data?.status;
  const previousStatus = useRef<IngestionJobStatus | undefined>(undefined);

  useEffect(() => {
    const wasActive = isActiveIngestionStatus(previousStatus.current);
    previousStatus.current = status;
    if (wasActive && status !== undefined && !isActiveIngestionStatus(status)) {
      void queryClient.invalidateQueries({ queryKey: policyQueryKeys.detail(policyId) });
      void queryClient.invalidateQueries({ queryKey: policyQueryKeys.lists() });
    }
  }, [status, policyId, queryClient]);

  return query;
}

export function useRetryIngestionJobMutation(policyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (jobId: string) => ingestionService.retryIngestionJob(jobId),
    onSuccess: async (job) => {
      queryClient.setQueryData(ingestionQueryKeys.job(job.id), job);
      await queryClient.invalidateQueries({ queryKey: policyQueryKeys.versions(policyId) });
    },
  });
}
