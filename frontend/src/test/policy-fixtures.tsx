import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { IngestionJob } from '../contracts/ingestion/ingestion.contract';
import type { Policy, PolicyChunk, PolicyVersion, PolicyVersionDetails } from '../contracts/policy/policy.contract';
import { PoliciesPage } from '../features/policies/pages/policies-page';
import { PolicyDetailsPage } from '../features/policies/pages/policy-details-page';
import { PolicyVersionPage } from '../features/policies/pages/policy-version-page';

export const POLICY_ID = '7d6f2b8e-4c1a-4f5e-9b2d-1a2b3c4d5e6f';
export const VERSION_ID = '0b1c2d3e-4f50-4617-8899-aabbccddeeff';
export const JOB_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

export function makePolicy(overrides: Partial<Policy> = {}): Policy {
  return {
    id: POLICY_ID,
    title: 'Information Security Policy',
    description: 'Company information security guidelines',
    category: 'SECURITY',
    status: 'ACTIVE',
    currentVersion: null,
    createdBy: { id: 'admin-id', name: 'Admin' },
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
    ...overrides,
  };
}

export function makeVersion(overrides: Partial<PolicyVersion> = {}): PolicyVersion {
  return {
    id: VERSION_ID,
    policyId: POLICY_ID,
    versionNumber: 1,
    originalFilename: 'information-security.pdf',
    storagePath: `policies/${POLICY_ID}/${VERSION_ID}.pdf`,
    fileHash: 'a'.repeat(64),
    ingestionStatus: 'PENDING',
    createdAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

export function makeJob(overrides: Partial<IngestionJob> = {}): IngestionJob {
  return {
    id: JOB_ID,
    policyId: POLICY_ID,
    policyVersionId: VERSION_ID,
    versionNumber: 1,
    status: 'PENDING',
    stage: 'QUEUED',
    attempts: 0,
    maxAttempts: 3,
    errorMessage: null,
    pageCount: null,
    emptyPageCount: null,
    chunkCount: null,
    startedAt: null,
    completedAt: null,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

export function makeVersionDetails(overrides: Partial<PolicyVersionDetails> = {}): PolicyVersionDetails {
  return {
    ...makeVersion(),
    isCurrent: false,
    pageCount: 0,
    chunkCount: 0,
    latestJob: makeJob(),
    ...overrides,
  };
}

export function makeChunk(index: number, overrides: Partial<PolicyChunk> = {}): PolicyChunk {
  return {
    id: `chunk-${index}`,
    policyId: POLICY_ID,
    policyVersionId: VERSION_ID,
    chunkIndex: index,
    content: `SEC-1.${index} Clause number ${index} content.`,
    sectionTitle: '1. Access Control',
    clauseIdentifier: `SEC-1.${index}`,
    pageStart: 1,
    pageEnd: 1,
    tokenCount: 10,
    createdAt: '2026-12-20T10:05:00.000Z',
    ...overrides,
  };
}

export function apiError(status: number, code: string, message: string): AxiosError {
  const response = {
    status,
    statusText: String(status),
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, error: { code, message } },
  } as AxiosResponse;
  return new AxiosError(message, String(status), undefined, undefined, response);
}

export function renderPolicyRoutes(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/policies" element={<PoliciesPage />} />
          <Route path="/admin/policies/:policyId" element={<PolicyDetailsPage />} />
          <Route path="/admin/policies/:policyId/versions/:versionId" element={<PolicyVersionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
