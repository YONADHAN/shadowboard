import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisDetail, AnalysisListData, AnalysisListItem } from '../../contracts/analysis/analysis.contract';
import * as analysisService from '../../services/analysis.service';
import { apiError } from '../../test/policy-fixtures';
import { AnalysisDetailPage } from './pages/analysis-detail-page';
import { AnalysisHistoryPage } from './pages/analysis-history-page';
import { AnalysisPage } from './pages/analysis-page';

vi.mock('../../services/analysis.service');

const mockedService = vi.mocked(analysisService);
const ANALYSIS_ID = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const REPORT = 'A colleague shared his VPN password with a contractor over chat.';

function analysis(overrides: Partial<AnalysisDetail> = {}): AnalysisDetail {
  return {
    id: ANALYSIS_ID,
    query: REPORT,
    status: 'POTENTIAL_VIOLATION',
    riskLevel: 'HIGH',
    summary: 'The reported sharing of credentials appears to conflict with the password rule.',
    decisionSource: 'LLM',
    model: 'llama-3.3-70b-versatile',
    promptVersion: 'analysis-v1',
    violations: [
      {
        id: 'violation-1',
        evidenceKey: 'E1',
        clauseIdentifier: 'SEC-2.1',
        policyId: 'policy-1',
        policyVersionId: 'version-1',
        policyTitle: 'Information Security Policy',
        policyVersion: 3,
        pageStart: 2,
        pageEnd: 2,
        explanation: 'Sharing a password with another person is prohibited.',
        evidence: 'Employees must never share their passwords',
      },
    ],
    recommendedActions: [{ action: 'Reset the VPN credentials.', reason: 'They may have been exposed.' }],
    missingInformation: ['Whether the contractor used the credentials.'],
    limitations: ['Based only on the reported description.'],
    evidence: [
      {
        key: 'E1',
        policyId: 'policy-1',
        policyVersionId: 'version-1',
        policyTitle: 'Information Security Policy',
        policyVersion: 3,
        sectionTitle: '2. Passwords',
        clauseIdentifier: 'SEC-2.1',
        pageStart: 2,
        pageEnd: 2,
        text: 'SEC-2.1 Passwords are personal and confidential. Employees must never share their passwords.',
      },
    ],
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function insufficientAnalysis(): AnalysisDetail {
  return analysis({
    status: 'INSUFFICIENT_INFORMATION',
    riskLevel: 'UNDETERMINED',
    decisionSource: 'RETRIEVAL_GATE',
    model: null,
    summary: 'No sufficiently relevant policy evidence was found for this description.',
    violations: [],
    recommendedActions: [],
    evidence: [],
  });
}

function listItem(overrides: Partial<AnalysisListItem> = {}): AnalysisListItem {
  return {
    id: ANALYSIS_ID,
    queryPreview: REPORT,
    status: 'POTENTIAL_VIOLATION',
    riskLevel: 'HIGH',
    summary: 'Credentials were reportedly shared.',
    violationCount: 1,
    decisionSource: 'LLM',
    createdAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function listData(items: AnalysisListItem[], overrides: Partial<AnalysisListData['pagination']> = {}): AnalysisListData {
  return {
    items,
    pagination: { page: 1, limit: 10, total: items.length, totalPages: 1, hasNextPage: false, hasPreviousPage: false, ...overrides },
  };
}

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/analysis" element={<AnalysisPage />} />
          <Route path="/analysis/history" element={<AnalysisHistoryPage />} />
          <Route path="/analysis/:analysisId" element={<AnalysisDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let setItemSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
});

afterEach(() => {
  expect(setItemSpy).not.toHaveBeenCalled();
  setItemSpy.mockRestore();
});

describe('AnalysisPage', () => {
  it('validates the description before submitting', async () => {
    const user = userEvent.setup();
    renderAt('/analysis');

    await user.click(screen.getByRole('button', { name: 'Analyse' }));
    expect(screen.getByText('Describe the incident or question')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Incident description'), 'too short');
    await user.click(screen.getByRole('button', { name: 'Analyse' }));
    expect(screen.getByText('Enter at least 10 characters')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Incident description'));
    await user.type(screen.getByLabelText('Incident description'), '?!?!?!?!?!?!');
    await user.click(screen.getByRole('button', { name: 'Analyse' }));
    expect(screen.getByText('The description must contain letters or numbers')).toBeInTheDocument();
    expect(mockedService.createAnalysis).not.toHaveBeenCalled();
  });

  it('rejects descriptions over the length limit', async () => {
    const user = userEvent.setup();
    renderAt('/analysis');

    const textarea = screen.getByLabelText('Incident description');
    await user.click(textarea);
    await user.paste('a'.repeat(2001));
    await user.click(screen.getByRole('button', { name: 'Analyse' }));

    expect(screen.getByText('Keep the description under 2000 characters')).toBeInTheDocument();
    expect(mockedService.createAnalysis).not.toHaveBeenCalled();
  });

  it('shows a loading state, prevents duplicate submissions and renders the grounded result', async () => {
    let resolve: (value: AnalysisDetail) => void = () => undefined;
    mockedService.createAnalysis.mockReturnValue(new Promise((done) => (resolve = done)));
    const user = userEvent.setup();
    renderAt('/analysis');

    await user.type(screen.getByLabelText('Incident description'), `  ${REPORT}  `);
    const button = screen.getByRole('button', { name: 'Analyse' });
    await user.click(button);
    await user.click(button);

    expect(mockedService.createAnalysis).toHaveBeenCalledTimes(1);
    expect(mockedService.createAnalysis).toHaveBeenCalledWith({ query: REPORT });
    expect(screen.getByText(/Searching policies and preparing the analysis/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyse/ })).toBeDisabled();

    resolve(analysis());

    const result = await screen.findByRole('article', { name: 'Analysis result' });
    expect(within(result).getByText('Potential violation')).toBeInTheDocument();
    expect(within(result).getByText('High risk')).toBeInTheDocument();
    expect(within(result).getByText(analysis().summary)).toBeInTheDocument();
    const violations = within(result).getByRole('list', { name: 'Potential violations' });
    expect(within(violations).getByText('SEC-2.1')).toBeInTheDocument();
    expect(within(violations).getByText('Information Security Policy · v3')).toBeInTheDocument();
    expect(within(violations).getByText('Page 2')).toBeInTheDocument();
    expect(within(violations).getByText('Employees must never share their passwords')).toBeInTheDocument();
    expect(within(violations).getByText('Sharing a password with another person is prohibited.')).toBeInTheDocument();
    expect(within(result).getByText('Reset the VPN credentials.')).toBeInTheDocument();
    expect(within(result).getByText('They may have been exposed.')).toBeInTheDocument();
    expect(within(result).getByRole('list', { name: 'Missing information' })).toHaveTextContent('Whether the contractor used the credentials.');
    expect(within(result).getByRole('list', { name: 'Limitations' })).toHaveTextContent('Based only on the reported description.');
    expect(within(result).getByText(/not legal advice/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open saved analysis' })).toHaveAttribute('href', `/analysis/${ANALYSIS_ID}`);
  });

  it('explains an abstention without showing violations', async () => {
    mockedService.createAnalysis.mockResolvedValue(insufficientAnalysis());
    const user = userEvent.setup();
    renderAt('/analysis');

    await user.type(screen.getByLabelText('Incident description'), 'What is the best biryani recipe in town?');
    await user.click(screen.getByRole('button', { name: 'Analyse' }));

    const result = await screen.findByRole('article', { name: 'Analysis result' });
    expect(within(result).getByText('Insufficient information')).toBeInTheDocument();
    expect(within(result).getByText('Risk undetermined')).toBeInTheDocument();
    expect(within(result).getByText(/no AI assessment was made/)).toBeInTheDocument();
    expect(within(result).queryByRole('list', { name: 'Potential violations' })).not.toBeInTheDocument();
  });

  it('shows the reviewed source evidence for a result without violations', async () => {
    mockedService.createAnalysis.mockResolvedValue(
      analysis({ status: 'NO_POLICY_VIOLATION_IDENTIFIED', riskLevel: 'LOW', violations: [], summary: 'The reported gift appears to be below the limit.' }),
    );
    const user = userEvent.setup();
    renderAt('/analysis');

    await user.type(screen.getByLabelText('Incident description'), REPORT);
    await user.click(screen.getByRole('button', { name: 'Analyse' }));

    const result = await screen.findByRole('article', { name: 'Analysis result' });
    expect(within(result).getByText('No policy violation identified')).toBeInTheDocument();
    expect(within(result).queryByRole('list', { name: 'Potential violations' })).not.toBeInTheDocument();
    expect(within(result).getByText('Policy evidence reviewed (1)')).toBeInTheDocument();
    expect(within(result).getByText(/SEC-2.1 Passwords are personal and confidential/)).toBeInTheDocument();
  });

  it.each([
    [429, 'ANALYSIS_RATE_LIMITED', 'The analysis service is busy. Please try again in a minute.'],
    [504, 'ANALYSIS_TIMEOUT', 'The analysis took too long to complete. Please try again.'],
    [502, 'ANALYSIS_CITATION_FAILED', 'The analysis cited policy text that could not be verified, so it was discarded. Please try again.'],
    [503, 'RETRIEVAL_UNAVAILABLE', 'Policy search is temporarily unavailable. Please try again shortly.'],
    [503, 'ANALYSIS_UNAVAILABLE', 'The analysis service is temporarily unavailable. Please try again later.'],
    [502, 'ANALYSIS_INVALID_OUTPUT', 'The analysis could not be completed reliably. Please try again.'],
    [409, 'ANALYSIS_EVIDENCE_CHANGED', 'A policy used in this analysis was updated or removed while it was running. Please submit the analysis again.'],
  ])('shows the server message for a %s error and keeps the form usable', async (status, code, message) => {
    mockedService.createAnalysis.mockRejectedValue(apiError(status, code, message));
    const user = userEvent.setup();
    renderAt('/analysis');

    await user.type(screen.getByLabelText('Incident description'), REPORT);
    await user.click(screen.getByRole('button', { name: 'Analyse' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Analysis result' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Analyse' })).toBeEnabled();
  });
});

describe('AnalysisHistoryPage', () => {
  it('lists analyses and filters by status', async () => {
    mockedService.listAnalyses.mockResolvedValue(listData([listItem(), listItem({ id: 'second', status: 'INSUFFICIENT_INFORMATION', riskLevel: 'UNDETERMINED', violationCount: 0, queryPreview: 'Second report' })]));
    const user = userEvent.setup();
    renderAt('/analysis/history');

    const list = await screen.findByRole('list', { name: 'Analyses' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText(REPORT).closest('a')).toHaveAttribute('href', `/analysis/${ANALYSIS_ID}`);
    expect(within(list).getByText('1 cited clause')).toBeInTheDocument();
    expect(mockedService.listAnalyses).toHaveBeenLastCalledWith({ page: 1, limit: 10, status: '' });

    await user.selectOptions(screen.getByLabelText('Status'), 'POTENTIAL_VIOLATION');
    await waitFor(() => expect(mockedService.listAnalyses).toHaveBeenLastCalledWith({ page: 1, limit: 10, status: 'POTENTIAL_VIOLATION' }));
  });

  it('pages through results', async () => {
    mockedService.listAnalyses.mockResolvedValue(listData([listItem()], { total: 11, totalPages: 2, hasNextPage: true }));
    const user = userEvent.setup();
    renderAt('/analysis/history');

    await screen.findByRole('list', { name: 'Analyses' });
    await user.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(mockedService.listAnalyses).toHaveBeenLastCalledWith({ page: 2, limit: 10, status: '' }));
  });

  it('shows an empty state', async () => {
    mockedService.listAnalyses.mockResolvedValue(listData([]));
    renderAt('/analysis/history');
    expect(await screen.findByText('No analyses yet')).toBeInTheDocument();
  });

  it('shows an error state when the list cannot be loaded', async () => {
    mockedService.listAnalyses.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred'));
    renderAt('/analysis/history');
    expect(await screen.findByRole('alert')).toHaveTextContent('An unexpected error occurred');
  });
});

describe('AnalysisDetailPage', () => {
  it('loads and renders a saved analysis', async () => {
    mockedService.getAnalysis.mockResolvedValue(analysis());
    renderAt(`/analysis/${ANALYSIS_ID}`);

    const result = await screen.findByRole('article', { name: 'Analysis result' });
    expect(mockedService.getAnalysis).toHaveBeenCalledWith(ANALYSIS_ID);
    expect(within(result).getByText(REPORT)).toBeInTheDocument();
    expect(within(result).getByText('Policy evidence reviewed (1)')).toBeInTheDocument();
  });

  it('shows not found for analyses that do not exist or belong to someone else', async () => {
    mockedService.getAnalysis.mockRejectedValue(apiError(404, 'ANALYSIS_NOT_FOUND', 'Analysis not found'));
    renderAt('/analysis/someone-elses-id');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Analysis not found');
    expect(alert).toHaveTextContent('belongs to another account');
  });
});
