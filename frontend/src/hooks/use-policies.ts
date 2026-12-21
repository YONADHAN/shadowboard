import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreatePolicyRequest,
  CreatePolicyVersionRequest,
  ListPoliciesParams,
} from '../contracts/policy/policy.contract';
import * as policyService from '../services/policy.service';

export const policyQueryKeys = {
  all: ['policies'] as const,
  lists: () => [...policyQueryKeys.all, 'list'] as const,
  list: (params: ListPoliciesParams) => [...policyQueryKeys.lists(), params] as const,
  details: () => [...policyQueryKeys.all, 'detail'] as const,
  detail: (policyId: string) => [...policyQueryKeys.details(), policyId] as const,
  versions: (policyId: string) => [...policyQueryKeys.detail(policyId), 'versions'] as const,
};

export function usePolicies(params: ListPoliciesParams) {
  return useQuery({
    queryKey: policyQueryKeys.list(params),
    queryFn: () => policyService.listPolicies(params),
    placeholderData: keepPreviousData,
  });
}

export function usePolicy(policyId: string | undefined) {
  return useQuery({
    queryKey: policyQueryKeys.detail(policyId ?? ''),
    queryFn: () => policyService.getPolicy(policyId as string),
    enabled: Boolean(policyId),
  });
}

export function usePolicyVersions(policyId: string | undefined) {
  return useQuery({
    queryKey: policyQueryKeys.versions(policyId ?? ''),
    queryFn: () => policyService.listPolicyVersions(policyId as string),
    enabled: Boolean(policyId),
  });
}

export function useCreatePolicyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: CreatePolicyRequest) => policyService.createPolicy(request),
    onSuccess: async (policy) => {
      queryClient.setQueryData(policyQueryKeys.detail(policy.id), policy);
      await queryClient.invalidateQueries({ queryKey: policyQueryKeys.lists() });
    },
  });
}

export function useCreatePolicyVersionMutation(policyId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: CreatePolicyVersionRequest) => policyService.createPolicyVersion(policyId, request),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: policyQueryKeys.detail(policyId) }),
        queryClient.invalidateQueries({ queryKey: policyQueryKeys.lists() }),
      ]);
    },
  });
}
