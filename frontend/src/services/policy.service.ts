import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import type {
  CreatePolicyRequest,
  CreatePolicyVersionRequest,
  ListPoliciesParams,
  Policy,
  PolicyListData,
  PolicyListResponse,
  PolicyResponse,
  PolicyVersion,
  PolicyVersionListResponse,
  PolicyVersionResponse,
} from '../contracts/policy/policy.contract';

function compactParams(params: ListPoliciesParams): Record<string, string | number> {
  const query: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      query[key] = typeof value === 'string' ? value.trim() : value;
    }
  }
  return query;
}

export async function listPolicies(params: ListPoliciesParams = {}): Promise<PolicyListData> {
  const response = await apiClient.get<PolicyListResponse>(API_ENDPOINTS.policies.list, { params: compactParams(params) });
  return response.data.data;
}

export async function getPolicy(policyId: string): Promise<Policy> {
  const response = await apiClient.get<PolicyResponse>(API_ENDPOINTS.policies.detail(policyId));
  return response.data.data;
}

export async function createPolicy(request: CreatePolicyRequest): Promise<Policy> {
  const response = await apiClient.post<PolicyResponse>(API_ENDPOINTS.policies.create, request);
  return response.data.data;
}

export async function listPolicyVersions(policyId: string): Promise<PolicyVersion[]> {
  const response = await apiClient.get<PolicyVersionListResponse>(API_ENDPOINTS.policies.versions(policyId));
  return response.data.data;
}

export async function createPolicyVersion(policyId: string, request: CreatePolicyVersionRequest): Promise<PolicyVersion> {
  const response = await apiClient.post<PolicyVersionResponse>(API_ENDPOINTS.policies.versions(policyId), request);
  return response.data.data;
}
