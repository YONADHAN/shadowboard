import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as ingestionService from '../../services/ingestion.service';
import * as policyService from '../../services/policy.service';
import {
  JOB_ID,
  POLICY_ID,
  VERSION_ID,
  apiError,
  makeChunk,
  makeJob,
  makePolicy,
  makeVersion,
  makeVersionDetails,
  renderPolicyRoutes,
} from '../../test/policy-fixtures';

vi.mock('../../services/policy.service');
vi.mock('../../services/ingestion.service');

const mockedPolicyService = vi.mocked(policyService);
const mockedIngestionService = vi.mocked(ingestionService);

function pdfFile(name = 'policy.pdf', type = 'application/pdf', size = 2048): File {
  return new File([new Uint8Array(size)], name, { type });
}

async function openDetails() {
  renderPolicyRoutes(`/admin/policies/${POLICY_ID}`);
  await screen.findByRole('heading', { name: 'Information Security Policy' });
}

beforeEach(() => {
  vi.resetAllMocks();
  mockedPolicyService.getPolicy.mockResolvedValue(makePolicy());
  mockedPolicyService.listPolicyVersions.mockResolvedValue([]);
  mockedPolicyService.listPolicies.mockResolvedValue({
    items: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
  });
});

describe('editing a policy', () => {
  it('sends only the changed fields and shows the saved policy', async () => {
    const user = userEvent.setup();
    mockedPolicyService.updatePolicy.mockResolvedValue(makePolicy({ title: 'Information Security Standard' }));
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit policy' });
    const title = within(dialog).getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Information Security Standard');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(mockedPolicyService.updatePolicy).toHaveBeenCalledWith(POLICY_ID, { title: 'Information Security Standard' });
    expect(await screen.findByText('Policy “Information Security Standard” saved.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Information Security Standard' })).toBeInTheDocument();
  });

  it('validates the form and does not call the API without changes', async () => {
    const user = userEvent.setup();
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit policy' });
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(within(dialog).getByText('Nothing has changed yet.')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Title'));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(within(dialog).getByText('Title is required')).toBeInTheDocument();
    expect(mockedPolicyService.updatePolicy).not.toHaveBeenCalled();
  });

  it('shows API errors from the update', async () => {
    const user = userEvent.setup();
    mockedPolicyService.updatePolicy.mockRejectedValue(apiError(404, 'POLICY_NOT_FOUND', 'Policy not found'));
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit policy' });
    await user.type(within(dialog).getByLabelText('Description'), ' (updated)');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await within(dialog).findByText('Policy not found')).toBeInTheDocument();
  });
});

describe('deleting a policy', () => {
  it('asks for confirmation before deleting', async () => {
    const user = userEvent.setup();
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete policy' });
    expect(within(dialog).getByText(/cannot be restored/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockedPolicyService.deletePolicy).not.toHaveBeenCalled();
  });

  it('deletes the policy and returns to the list with a confirmation', async () => {
    const user = userEvent.setup();
    mockedPolicyService.deletePolicy.mockResolvedValue({ id: POLICY_ID, deletedAt: '2026-12-21T00:00:00.000Z', removedIndexEntries: 18 });
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Delete policy' })).getByRole('button', { name: 'Delete policy' }));

    expect(mockedPolicyService.deletePolicy).toHaveBeenCalledWith(POLICY_ID);
    expect(await screen.findByText('Policy “Information Security Policy” deleted.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Policies' })).toBeInTheDocument();
  });

  it('keeps the dialog open and shows the error when deletion fails', async () => {
    const user = userEvent.setup();
    mockedPolicyService.deletePolicy.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'Database unavailable'));
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete policy' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete policy' }));

    expect(await within(dialog).findByText('Database unavailable')).toBeInTheDocument();
  });
});

describe('uploading a PDF version', () => {
  it('rejects files that are not PDFs before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Upload new version' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload new version' });
    const input = within(dialog).getByLabelText('Policy document (PDF)');

    await user.click(within(dialog).getByRole('button', { name: 'Upload PDF' }));
    expect(within(dialog).getByText('Choose a PDF file to upload')).toBeInTheDocument();

    await user.upload(input, pdfFile('notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
    expect(within(dialog).getByText('Only PDF files can be uploaded')).toBeInTheDocument();

    await user.upload(input, pdfFile('fake.pdf', 'text/plain'));
    expect(within(dialog).getByText('The selected file is not a PDF')).toBeInTheDocument();

    await user.upload(input, pdfFile('huge.pdf', 'application/pdf', 21 * 1024 * 1024));
    expect(within(dialog).getByText('The file must be 20 MB or smaller')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Upload PDF' }));
    expect(mockedPolicyService.uploadPolicyVersion).not.toHaveBeenCalled();
  });

  it('shows upload progress and opens the new version with its ingestion status', async () => {
    const user = userEvent.setup();
    let finishUpload: () => void = () => undefined;
    mockedPolicyService.uploadPolicyVersion.mockImplementation((_policyId, _file, onProgress) => {
      onProgress?.(45);
      return new Promise((resolve) => {
        finishUpload = () => resolve({ jobId: JOB_ID, policyId: POLICY_ID, versionId: VERSION_ID, versionNumber: 1, status: 'PENDING' });
      });
    });
    mockedPolicyService.getPolicyVersion.mockResolvedValue(makeVersionDetails());
    mockedIngestionService.getIngestionJob.mockResolvedValue(makeJob());
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Upload new version' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload new version' });
    const file = pdfFile();
    await user.upload(within(dialog).getByLabelText('Policy document (PDF)'), file);
    await user.click(within(dialog).getByRole('button', { name: 'Upload PDF' }));

    const progress = await within(dialog).findByRole('progressbar', { name: 'Upload progress' });
    expect(progress).toHaveAttribute('aria-valuenow', '45');
    expect(mockedPolicyService.uploadPolicyVersion).toHaveBeenCalledWith(POLICY_ID, file, expect.any(Function));

    finishUpload();

    expect(await screen.findByRole('heading', { name: 'Version 1' })).toBeInTheDocument();
    const status = await screen.findByLabelText('Ingestion status');
    expect(within(status).getByText('Pending')).toBeInTheDocument();
    expect(within(status).getByText('Waiting in queue')).toBeInTheDocument();
  });

  it('shows server-side upload errors', async () => {
    const user = userEvent.setup();
    mockedPolicyService.uploadPolicyVersion.mockRejectedValue(
      apiError(409, 'DUPLICATE_DOCUMENT', 'This document has already been uploaded as version 1'),
    );
    await openDetails();

    await user.click(screen.getByRole('button', { name: 'Upload new version' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload new version' });
    await user.upload(within(dialog).getByLabelText('Policy document (PDF)'), pdfFile());
    await user.click(within(dialog).getByRole('button', { name: 'Upload PDF' }));

    expect(await within(dialog).findByText('This document has already been uploaded as version 1')).toBeInTheDocument();
  });
});

describe('version history', () => {
  it('links every version to its details page and marks the current one', async () => {
    const v1 = makeVersion({ id: 'v1', versionNumber: 1, ingestionStatus: 'READY' });
    const v2 = makeVersion({ id: 'v2', versionNumber: 2, ingestionStatus: 'FAILED' });
    mockedPolicyService.getPolicy.mockResolvedValue(makePolicy({ currentVersion: v1 }));
    mockedPolicyService.listPolicyVersions.mockResolvedValue([v2, v1]);
    await openDetails();

    const history = await screen.findByRole('list', { name: 'Version history' });
    expect(within(history).getByRole('link', { name: 'Version 2' })).toHaveAttribute('href', `/admin/policies/${POLICY_ID}/versions/v2`);
    expect(within(history).getByRole('link', { name: 'Version 1' })).toHaveAttribute('href', `/admin/policies/${POLICY_ID}/versions/v1`);
    expect(within(history).getByText('FAILED')).toBeInTheDocument();
    expect(within(history).getByText('Current')).toBeInTheDocument();
  });
});

describe('version page', () => {
  it('polls the ingestion job until it completes and then shows the chunks', async () => {
    mockedPolicyService.getPolicyVersion
      .mockResolvedValueOnce(makeVersionDetails({ ingestionStatus: 'PROCESSING', latestJob: makeJob({ status: 'PROCESSING' }) }))
      .mockResolvedValue(
        makeVersionDetails({ ingestionStatus: 'READY', isCurrent: true, pageCount: 2, chunkCount: 2, latestJob: makeJob({ status: 'COMPLETED' }) }),
      );
    mockedIngestionService.getIngestionJob
      .mockResolvedValueOnce(makeJob({ status: 'PROCESSING', stage: 'EMBEDDING', attempts: 1 }))
      .mockResolvedValue(makeJob({ status: 'COMPLETED', stage: 'PUBLISHED', attempts: 1, chunkCount: 2, pageCount: 2 }));
    mockedPolicyService.listPolicyVersionChunks.mockResolvedValue({
      items: [makeChunk(0), makeChunk(1)],
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
    });

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);

    const status = await screen.findByLabelText('Ingestion status');
    expect(within(status).getByText('Creating embeddings')).toBeInTheDocument();
    expect(within(status).getByText('Updating automatically')).toBeInTheDocument();
    expect(screen.getByText(/Chunks are available once/)).toBeInTheDocument();

    await waitFor(() => expect(within(screen.getByLabelText('Ingestion status')).getByText('Completed')).toBeInTheDocument(), {
      timeout: 4000,
    });
    const chunks = await screen.findByRole('list', { name: 'Chunks' });
    expect(within(chunks).getAllByRole('listitem')).toHaveLength(2);
    expect(within(chunks).getByText('SEC-1.0')).toBeInTheDocument();
    expect(screen.getByText('Current')).toBeInTheDocument();
    expect(mockedIngestionService.getIngestionJob).toHaveBeenCalledWith(JOB_ID);
    expect(mockedPolicyService.listPolicyVersionChunks).toHaveBeenCalledWith(POLICY_ID, VERSION_ID, { page: 1, limit: 10 });
  });

  it('shows the failure reason and retries a failed job', async () => {
    const user = userEvent.setup();
    const failed = makeJob({ status: 'FAILED', stage: 'EXTRACTING', attempts: 1, errorMessage: 'The PDF contains little or no selectable text.' });
    mockedPolicyService.getPolicyVersion.mockResolvedValue(makeVersionDetails({ ingestionStatus: 'FAILED', latestJob: failed }));
    mockedIngestionService.getIngestionJob.mockResolvedValueOnce(failed).mockResolvedValue(makeJob({ status: 'PENDING' }));
    mockedIngestionService.retryIngestionJob.mockResolvedValue(makeJob({ status: 'PENDING' }));

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);

    const status = await screen.findByLabelText('Ingestion status');
    expect(within(status).getByText('The PDF contains little or no selectable text.')).toBeInTheDocument();
    await user.click(within(status).getByRole('button', { name: 'Retry ingestion' }));

    expect(mockedIngestionService.retryIngestionJob).toHaveBeenCalledWith(JOB_ID);
    expect(await within(screen.getByLabelText('Ingestion status')).findByText('Pending')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Ingestion status')).queryByRole('button', { name: 'Retry ingestion' })).not.toBeInTheDocument();
  });

  it('shows retry errors', async () => {
    const user = userEvent.setup();
    const failed = makeJob({ status: 'FAILED', errorMessage: 'Processing failed during the embedding stage' });
    mockedPolicyService.getPolicyVersion.mockResolvedValue(makeVersionDetails({ ingestionStatus: 'FAILED', latestJob: failed }));
    mockedIngestionService.getIngestionJob.mockResolvedValue(failed);
    mockedIngestionService.retryIngestionJob.mockRejectedValue(apiError(409, 'INGESTION_JOB_NOT_RETRYABLE', 'The policy for this job was deleted'));

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);
    await user.click(await screen.findByRole('button', { name: 'Retry ingestion' }));

    expect(await screen.findByText('The policy for this job was deleted')).toBeInTheDocument();
  });

  it('paginates chunks', async () => {
    const user = userEvent.setup();
    mockedPolicyService.getPolicyVersion.mockResolvedValue(
      makeVersionDetails({ ingestionStatus: 'READY', chunkCount: 12, latestJob: makeJob({ status: 'COMPLETED' }) }),
    );
    mockedIngestionService.getIngestionJob.mockResolvedValue(makeJob({ status: 'COMPLETED', stage: 'PUBLISHED' }));
    mockedPolicyService.listPolicyVersionChunks.mockImplementation(async (_policyId, _versionId, { page }) => ({
      items: page === 1 ? Array.from({ length: 10 }, (_, index) => makeChunk(index)) : [makeChunk(10), makeChunk(11)],
      pagination: { page, limit: 10, total: 12, totalPages: 2, hasNextPage: page === 1, hasPreviousPage: page === 2 },
    }));

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);

    expect(await screen.findByText('Showing 1–10 of 12')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 11–12 of 12')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Chunks' })).getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows an empty state when a processed version has no chunks', async () => {
    mockedPolicyService.getPolicyVersion.mockResolvedValue(makeVersionDetails({ ingestionStatus: 'READY', latestJob: null }));
    mockedPolicyService.listPolicyVersionChunks.mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
    });

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);

    expect(await screen.findByText('No chunks')).toBeInTheDocument();
    expect(screen.getByText(/recorded without a document/)).toBeInTheDocument();
  });

  it('shows not found for a missing version', async () => {
    mockedPolicyService.getPolicyVersion.mockRejectedValue(apiError(404, 'POLICY_VERSION_NOT_FOUND', 'Policy version not found'));

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);

    expect(await screen.findByText('Version not found')).toBeInTheDocument();
  });

  it('shows a loading state while the version loads', async () => {
    mockedPolicyService.getPolicyVersion.mockReturnValue(new Promise(() => {}));

    renderPolicyRoutes(`/admin/policies/${POLICY_ID}/versions/${VERSION_ID}`);

    expect(await screen.findByText('Loading version')).toBeInTheDocument();
  });
});
