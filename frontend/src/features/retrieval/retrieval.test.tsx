import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RetrievalEvidence, RetrievalResult } from '../../contracts/retrieval/retrieval.contract';
import * as retrievalService from '../../services/retrieval.service';
import { apiError } from '../../test/policy-fixtures';
import { RetrievalTestPage } from './pages/retrieval-test-page';

vi.mock('../../services/retrieval.service');

const mockedService = vi.mocked(retrievalService);

function evidence(overrides: Partial<RetrievalEvidence> = {}): RetrievalEvidence {
  return {
    chunkId: 'chunk-1',
    policyId: 'policy-1',
    policyVersionId: 'version-1',
    policyTitle: 'Information Security Policy',
    policyVersionNumber: 2,
    sectionTitle: '2. Passwords and Authentication',
    clauseIdentifier: 'SEC-2.1',
    pageStart: 1,
    pageEnd: 2,
    content: 'Employees must never share their passwords.',
    bm25Rank: 1,
    vectorRank: 3,
    bm25Score: -4.21,
    vectorDistance: 0.294,
    rrfScore: 1 / 61 + 1 / 63,
    ...overrides,
  };
}

function result(overrides: Partial<RetrievalResult> = {}): RetrievalResult {
  return {
    status: 'EVIDENCE_FOUND',
    query: 'An employee shared their password.',
    results: [evidence(), evidence({ chunkId: 'chunk-2', clauseIdentifier: 'SEC-2.4', bm25Rank: null, bm25Score: null, vectorRank: 1 })],
    metadata: {
      gateReason: 'STRONG_SEMANTIC_MATCH',
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      rrfK: 60,
      candidateLimit: 30,
      bm25ResultCount: 12,
      vectorResultCount: 30,
      fusedResultCount: 34,
      durationMs: 41.2,
      bm25DurationMs: 1.1,
      vectorDurationMs: 2.3,
    },
    ...overrides,
  };
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RetrievalTestPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('RetrievalTestPage', () => {
  it('validates the query before searching', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Search policies' }));
    expect(screen.getByText('Enter a description to search for')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Description or question'), 'ab');
    await user.click(screen.getByRole('button', { name: 'Search policies' }));
    expect(screen.getByText('Enter at least 3 characters')).toBeInTheDocument();
    expect(mockedService.searchPolicies).not.toHaveBeenCalled();
  });

  it('shows the gate decision and the ranked clauses with their scores and citations', async () => {
    const user = userEvent.setup();
    mockedService.searchPolicies.mockResolvedValue(result());
    renderPage();

    await user.type(screen.getByLabelText('Description or question'), '  An employee shared their password.  ');
    await user.selectOptions(screen.getByLabelText('Results'), '5');
    await user.click(screen.getByRole('button', { name: 'Search policies' }));

    expect(mockedService.searchPolicies).toHaveBeenCalledWith({ query: 'An employee shared their password.', limit: 5 });
    const decision = await screen.findByLabelText('Relevance decision');
    expect(within(decision).getByText('Evidence found')).toBeInTheDocument();
    expect(within(decision).getByText(/Fused 34/)).toBeInTheDocument();

    const items = within(screen.getByRole('list', { name: 'Retrieved clauses' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const first = items[0] as HTMLElement;
    expect(within(first).getByText('SEC-2.1')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'Information Security Policy · v2' })).toHaveAttribute(
      'href',
      '/admin/policies/policy-1/versions/version-1',
    );
    expect(within(first).getByText('2. Passwords and Authentication · Pages 1–2')).toBeInTheDocument();
    expect(within(first).getByText('#1 (-4.21)')).toBeInTheDocument();
    expect(within(first).getByText('#3 (distance 0.294)')).toBeInTheDocument();
    expect(within(first).getByText('0.0323')).toBeInTheDocument();
    expect(within(items[1] as HTMLElement).getByText('not found')).toBeInTheDocument();
  });

  it('shows an abstention instead of weak matches', async () => {
    const user = userEvent.setup();
    mockedService.searchPolicies.mockResolvedValue(
      result({ status: 'INSUFFICIENT_EVIDENCE', results: [], metadata: { ...result().metadata, gateReason: 'WEAK_EVIDENCE' } }),
    );
    renderPage();

    await user.type(screen.getByLabelText('Description or question'), 'What is on the cafeteria menu?');
    await user.click(screen.getByRole('button', { name: 'Search policies' }));

    expect(await screen.findByText('Insufficient evidence')).toBeInTheDocument();
    expect(screen.getByText('No reliable policy evidence')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Retrieved clauses' })).not.toBeInTheDocument();
  });

  it('shows API errors', async () => {
    const user = userEvent.setup();
    mockedService.searchPolicies.mockRejectedValue(
      apiError(503, 'RETRIEVAL_UNAVAILABLE', 'Policy search is temporarily unavailable. Please try again shortly.'),
    );
    renderPage();

    await user.type(screen.getByLabelText('Description or question'), 'shared password');
    await user.click(screen.getByRole('button', { name: 'Search policies' }));

    expect(await screen.findByText('Policy search is temporarily unavailable. Please try again shortly.')).toBeInTheDocument();
  });
});
