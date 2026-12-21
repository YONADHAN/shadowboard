import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaginationMeta, Policy, PolicyListData, PolicyVersion } from '../../contracts/policy/policy.contract';
import * as policyService from '../../services/policy.service';
import { PoliciesPage } from './pages/policies-page';
import { PolicyDetailsPage } from './pages/policy-details-page';

vi.mock('../../services/policy.service');

const mockedService = vi.mocked(policyService);
const POLICY_ID = '7d6f2b8e-4c1a-4f5e-9b2d-1a2b3c4d5e6f';

function makeVersion(overrides: Partial<PolicyVersion> = {}): PolicyVersion {
  return {
    id: `version-${overrides.versionNumber ?? 1}`,
    policyId: POLICY_ID,
    versionNumber: 1,
    originalFilename: 'information-security-v1.pdf',
    storagePath: null,
    fileHash: null,
    ingestionStatus: 'PENDING',
    createdAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function makePolicy(overrides: Partial<Policy> = {}): Policy {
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

function makeList(items: Policy[], pagination: Partial<PaginationMeta> = {}): PolicyListData {
  return {
    items,
    pagination: {
      page: 1,
      limit: 10,
      total: items.length,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
      ...pagination,
    },
  };
}

function apiError(status: number, code: string, message: string): AxiosError {
  const response = {
    status,
    statusText: String(status),
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, error: { code, message } },
  } as AxiosResponse;
  return new AxiosError(message, String(status), undefined, undefined, response);
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/policies" element={<PoliciesPage />} />
          <Route path="/admin/policies/:policyId" element={<PolicyDetailsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('PoliciesPage', () => {
  it('renders the policy list', async () => {
    mockedService.listPolicies.mockResolvedValue(
      makeList([
        makePolicy({ currentVersion: makeVersion({ ingestionStatus: 'READY', versionNumber: 3 }) }),
        makePolicy({ id: 'second', title: 'Data Privacy Policy', category: 'PRIVACY', status: 'ARCHIVED' }),
      ]),
    );

    renderAt('/admin/policies');

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1] as HTMLElement).getByRole('link', { name: 'Information Security Policy' })).toHaveAttribute(
      'href',
      `/admin/policies/${POLICY_ID}`,
    );
    expect(within(rows[1] as HTMLElement).getByText('v3')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('Privacy')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('Archived')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('None published')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–2 of 2')).toBeInTheDocument();
    expect(mockedService.listPolicies).toHaveBeenCalledWith({ page: 1, limit: 10, search: '', category: '', status: '' });
  });

  it('renders the loading state', async () => {
    mockedService.listPolicies.mockReturnValue(new Promise(() => {}));

    renderAt('/admin/policies');

    expect(await screen.findByText('Loading policies')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders the empty state', async () => {
    mockedService.listPolicies.mockResolvedValue(makeList([]));

    renderAt('/admin/policies');

    expect(await screen.findByText('No policies yet')).toBeInTheDocument();
  });

  it('renders the filtered empty state with a way to clear filters', async () => {
    mockedService.listPolicies.mockResolvedValue(makeList([]));

    renderAt('/admin/policies?category=PRIVACY');

    expect(await screen.findByText('No policies match your filters')).toBeInTheDocument();
    expect(mockedService.listPolicies).toHaveBeenCalledWith(expect.objectContaining({ category: 'PRIVACY' }));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(mockedService.listPolicies).toHaveBeenLastCalledWith(expect.objectContaining({ category: '' })),
    );
  });

  it('renders the error state and retries', async () => {
    mockedService.listPolicies.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR', 'Server exploded'));
    mockedService.listPolicies.mockResolvedValue(makeList([makePolicy()]));

    renderAt('/admin/policies');

    expect(await screen.findByText('Could not load policies')).toBeInTheDocument();
    expect(screen.getByText('Server exploded')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Information Security Policy' })).toBeInTheDocument();
  });

  it('validates the create policy form before calling the API', async () => {
    const user = userEvent.setup();
    mockedService.listPolicies.mockResolvedValue(makeList([makePolicy()]));
    renderAt('/admin/policies');
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Create policy' }));
    const dialog = screen.getByRole('dialog', { name: 'Create policy' });
    await user.click(within(dialog).getByRole('button', { name: 'Create policy' }));

    expect(within(dialog).getByText('Title is required')).toBeInTheDocument();
    expect(within(dialog).getByText('Category is required')).toBeInTheDocument();
    expect(mockedService.createPolicy).not.toHaveBeenCalled();
  });

  it('shows API validation errors on the create form', async () => {
    const user = userEvent.setup();
    mockedService.listPolicies.mockResolvedValue(makeList([makePolicy()]));
    const error = apiError(400, 'VALIDATION_ERROR', 'Request validation failed');
    (error.response?.data as { error: { details: unknown } }).error.details = [{ field: 'title', message: 'Title already taken' }];
    mockedService.createPolicy.mockRejectedValue(error);
    renderAt('/admin/policies');
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Create policy' }));
    const dialog = screen.getByRole('dialog', { name: 'Create policy' });
    await user.type(within(dialog).getByLabelText('Title'), 'Duplicate');
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'SECURITY');
    await user.click(within(dialog).getByRole('button', { name: 'Create policy' }));

    expect(await within(dialog).findAllByText('Title already taken')).not.toHaveLength(0);
  });

  it('creates a policy and refreshes the list', async () => {
    const user = userEvent.setup();
    const created = makePolicy({ id: 'new-policy', title: 'Acceptable Use Policy', category: 'IT' });
    mockedService.listPolicies.mockResolvedValueOnce(makeList([])).mockResolvedValue(makeList([created]));
    mockedService.createPolicy.mockResolvedValue(created);
    renderAt('/admin/policies');
    await screen.findByText('No policies yet');

    await user.click(screen.getAllByRole('button', { name: 'Create policy' })[0] as HTMLElement);
    const dialog = screen.getByRole('dialog', { name: 'Create policy' });
    await user.type(within(dialog).getByLabelText('Title'), '  Acceptable Use Policy  ');
    await user.selectOptions(within(dialog).getByLabelText('Category'), 'IT');
    await user.click(within(dialog).getByRole('button', { name: 'Create policy' }));

    expect(mockedService.createPolicy).toHaveBeenCalledWith({ title: 'Acceptable Use Policy', description: null, category: 'IT' });
    expect(await screen.findByRole('link', { name: 'Acceptable Use Policy' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/created\./)).toBeInTheDocument();
    expect(mockedService.listPolicies).toHaveBeenCalledTimes(2);
  });
});

describe('PolicyDetailsPage', () => {
  it('renders metadata, the current published version and version history', async () => {
    const v1 = makeVersion({ id: 'v1', versionNumber: 1, ingestionStatus: 'READY' });
    const v2 = makeVersion({ id: 'v2', versionNumber: 2, ingestionStatus: 'PENDING', originalFilename: 'information-security-v2.pdf' });
    mockedService.getPolicy.mockResolvedValue(makePolicy({ currentVersion: v1 }));
    mockedService.listPolicyVersions.mockResolvedValue([v2, v1]);

    renderAt(`/admin/policies/${POLICY_ID}`);

    expect(await screen.findByRole('heading', { name: 'Information Security Policy' })).toBeInTheDocument();
    expect(screen.getByText('Company information security guidelines')).toBeInTheDocument();
    const history = await screen.findByRole('list', { name: 'Version history' });
    const items = within(history).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0] as HTMLElement).getByText('Version 2')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText('PENDING')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText('Not published')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('READY')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('Current')).toBeInTheDocument();
    const published = screen.getByRole('heading', { name: 'Current published version' }).parentElement as HTMLElement;
    expect(within(published).getByText('Version 1')).toBeInTheDocument();
  });

  it('renders an empty version history', async () => {
    mockedService.getPolicy.mockResolvedValue(makePolicy());
    mockedService.listPolicyVersions.mockResolvedValue([]);

    renderAt(`/admin/policies/${POLICY_ID}`);

    expect(await screen.findByText('No versions yet')).toBeInTheDocument();
    expect(screen.getByText(/No published version yet/)).toBeInTheDocument();
  });

  it('renders not found for a missing policy', async () => {
    mockedService.getPolicy.mockRejectedValue(apiError(404, 'POLICY_NOT_FOUND', 'Policy not found'));
    mockedService.listPolicyVersions.mockRejectedValue(apiError(404, 'POLICY_NOT_FOUND', 'Policy not found'));

    renderAt(`/admin/policies/${POLICY_ID}`);

    expect(await screen.findByText('Policy not found')).toBeInTheDocument();
  });

  it('creates a version and shows it as PENDING without publishing it', async () => {
    const user = userEvent.setup();
    const pending = makeVersion({ id: 'v1', versionNumber: 1, originalFilename: 'information-security-v2.pdf' });
    mockedService.getPolicy.mockResolvedValue(makePolicy());
    mockedService.listPolicyVersions.mockResolvedValueOnce([]).mockResolvedValue([pending]);
    mockedService.createPolicyVersion.mockResolvedValue(pending);
    renderAt(`/admin/policies/${POLICY_ID}`);
    await screen.findByText('No versions yet');

    await user.click(screen.getByRole('button', { name: 'Add new version' }));
    const dialog = screen.getByRole('dialog', { name: 'Add new version' });
    await user.click(within(dialog).getByRole('button', { name: 'Create version' }));
    expect(within(dialog).getByText('Filename is required')).toBeInTheDocument();
    expect(mockedService.createPolicyVersion).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Original filename'), 'information-security-v2.pdf');
    await user.click(within(dialog).getByRole('button', { name: 'Create version' }));

    expect(mockedService.createPolicyVersion).toHaveBeenCalledWith(POLICY_ID, {
      original_filename: 'information-security-v2.pdf',
      storage_path: null,
      file_hash: null,
    });
    expect(await screen.findByText(/Version 1 created with status PENDING/)).toBeInTheDocument();
    const history = await screen.findByRole('list', { name: 'Version history' });
    expect(within(history).getByText('PENDING')).toBeInTheDocument();
    expect(within(history).getByText('Not published')).toBeInTheDocument();
    expect(within(history).queryByText('Current')).not.toBeInTheDocument();
    expect(screen.getByText(/No published version yet/)).toBeInTheDocument();
  });
});
