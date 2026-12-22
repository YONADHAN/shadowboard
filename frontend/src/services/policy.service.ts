import { apiClient } from '../api/axios';
import { API_ENDPOINTS } from '../api/endpoints';
import {
  PDF_UPLOAD_RULES,
  type CreatePolicyRequest,
  type CreatePolicyVersionRequest,
  type DeletedPolicy,
  type DeletedPolicyResponse,
  type ListPoliciesParams,
  type Policy,
  type PolicyChunkListData,
  type PolicyChunkListResponse,
  type PolicyListData,
  type PolicyListResponse,
  type PolicyResponse,
  type PolicyVersion,
  type PolicyVersionDetails,
  type PolicyVersionDetailsResponse,
  type PolicyVersionListResponse,
  type PolicyVersionResponse,
  type UpdatePolicyRequest,
  type UploadPolicyVersionResponse,
  type UploadPolicyVersionResult,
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

export async function updatePolicy(policyId: string, request: UpdatePolicyRequest): Promise<Policy> {
  const response = await apiClient.patch<PolicyResponse>(API_ENDPOINTS.policies.detail(policyId), request);
  return response.data.data;
}

export async function deletePolicy(policyId: string): Promise<DeletedPolicy> {
  const response = await apiClient.delete<DeletedPolicyResponse>(API_ENDPOINTS.policies.detail(policyId));
  return response.data.data;
}

export async function uploadPolicyVersion(
  policyId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<UploadPolicyVersionResult> {
  const formData = new FormData();
  formData.append('file', file, file.name);
  const response = await apiClient.post<UploadPolicyVersionResponse>(API_ENDPOINTS.policies.uploadVersion(policyId), formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: PDF_UPLOAD_RULES.UPLOAD_TIMEOUT_MS,
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    },
  });
  return response.data.data;
}

export async function getPolicyVersion(policyId: string, versionId: string): Promise<PolicyVersionDetails> {
  const response = await apiClient.get<PolicyVersionDetailsResponse>(API_ENDPOINTS.policies.versionDetail(policyId, versionId));
  return response.data.data;
}

export async function listPolicyVersionChunks(
  policyId: string,
  versionId: string,
  params: { page: number; limit: number },
): Promise<PolicyChunkListData> {
  const response = await apiClient.get<PolicyChunkListResponse>(API_ENDPOINTS.policies.versionChunks(policyId, versionId), { params });
  return response.data.data;
}
