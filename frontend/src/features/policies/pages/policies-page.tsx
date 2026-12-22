import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../../components/common/empty-state';
import { ErrorState } from '../../../components/common/error-state';
import { FormAlert } from '../../../components/common/form-alert';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Modal } from '../../../components/ui/modal';
import { Select } from '../../../components/ui/select';
import {
  POLICY_CATEGORIES,
  POLICY_STATUSES,
  type ListPoliciesParams,
  type Policy,
  type PolicyCategory,
  type PolicyStatus,
} from '../../../contracts/policy/policy.contract';
import { useDebounce } from '../../../hooks/use-debounce';
import { usePolicies } from '../../../hooks/use-policies';
import { formatEnumLabel, getApiErrorMessage } from '../../../lib/utils';
import { CreatePolicyForm } from '../components/create-policy-form';
import { policyDetailsPath } from '../../../routes/paths';
import { PolicyPagination, PolicyTable, PolicyTableSkeleton } from '../components/policy-table';
import { formatCategory } from '../policy-format';

const PAGE_SIZE = 10;
const CATEGORY_OPTIONS = POLICY_CATEGORIES.map((category) => ({ value: category, label: formatCategory(category) }));
const STATUS_OPTIONS = POLICY_STATUSES.map((status) => ({ value: status, label: formatEnumLabel(status) }));

function readCategory(value: string | null): PolicyCategory | '' {
  return value && (POLICY_CATEGORIES as readonly string[]).includes(value) ? (value as PolicyCategory) : '';
}

function readStatus(value: string | null): PolicyStatus | '' {
  return value && (POLICY_STATUSES as readonly string[]).includes(value) ? (value as PolicyStatus) : '';
}

function readPage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function readDeletedPolicyTitle(state: unknown): string | null {
  if (typeof state === 'object' && state !== null && 'deletedPolicyTitle' in state && typeof state.deletedPolicyTitle === 'string') {
    return state.deletedPolicyTitle;
  }
  return null;
}

export function PoliciesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchInput, setSearchInput] = useState(searchParams.get('search') ?? '');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createdPolicy, setCreatedPolicy] = useState<Policy | null>(null);
  const location = useLocation();
  const deletedPolicyTitle = readDeletedPolicyTitle(location.state);
  const debouncedSearch = useDebounce(searchInput.trim(), 300);
  const appliedSearch = useRef(searchInput.trim());

  const page = readPage(searchParams.get('page'));
  const category = readCategory(searchParams.get('category'));
  const status = readStatus(searchParams.get('status'));
  const search = searchParams.get('search') ?? '';

  const updateParams = useCallback(
    (updates: Record<string, string | number | null>) => {
      setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(updates)) {
          if (value === null || value === '' || (key === 'page' && value === 1)) {
            next.delete(key);
          } else {
            next.set(key, String(value));
          }
        }
        return next;
      },
      { replace: true },
    );
    },
    [setSearchParams],
  );

  useEffect(() => {
    if (debouncedSearch !== appliedSearch.current) {
      appliedSearch.current = debouncedSearch;
      updateParams({ search: debouncedSearch, page: 1 });
    }
  }, [debouncedSearch, updateParams]);

  const params: ListPoliciesParams = { page, limit: PAGE_SIZE, search, category, status };
  const policiesQuery = usePolicies(params);
  const hasFilters = Boolean(search || category || status);

  function clearFilters() {
    setSearchInput('');
    appliedSearch.current = '';
    updateParams({ search: null, category: null, status: null, page: 1 });
  }

  function handleCreated(policy: Policy) {
    setIsCreateOpen(false);
    setCreatedPolicy(policy);
    updateParams({ page: 1 });
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Policies</h1>
          <p className="mt-1 text-sm text-slate-600">Manage company policies and their version history.</p>
        </div>
        <Button onClick={() => setIsCreateOpen(true)}>Create policy</Button>
      </div>

      {deletedPolicyTitle && !createdPolicy && <FormAlert tone="success">Policy “{deletedPolicyTitle}” deleted.</FormAlert>}

      {createdPolicy && (
        <FormAlert tone="success">
          Policy “{createdPolicy.title}” created.{' '}
          <Link to={policyDetailsPath(createdPolicy.id)} className="font-medium underline">
            Open policy
          </Link>
        </FormAlert>
      )}

      <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <Input
          label="Search by title"
          type="search"
          name="search"
          placeholder="Search policies…"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <Select
          label="Category"
          placeholder="All categories"
          options={CATEGORY_OPTIONS}
          value={category}
          onChange={(event) => updateParams({ category: event.target.value, page: 1 })}
        />
        <Select
          label="Status"
          placeholder="All statuses"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(event) => updateParams({ status: event.target.value, page: 1 })}
        />
      </div>

      {policiesQuery.isPending ? (
        <PolicyTableSkeleton />
      ) : policiesQuery.isError ? (
        <ErrorState
          title="Could not load policies"
          message={getApiErrorMessage(policiesQuery.error)}
          action={
            <Button variant="secondary" onClick={() => void policiesQuery.refetch()} isLoading={policiesQuery.isFetching}>
              Try again
            </Button>
          }
        />
      ) : policiesQuery.data.items.length === 0 ? (
        hasFilters ? (
          <EmptyState
            title="No policies match your filters"
            message="Try a different search or clear the filters."
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No policies yet"
            message="Create your first policy to start building the compliance library."
            action={<Button onClick={() => setIsCreateOpen(true)}>Create policy</Button>}
          />
        )
      ) : (
        <div className="space-y-4">
          <PolicyTable policies={policiesQuery.data.items} />
          <PolicyPagination
            pagination={policiesQuery.data.pagination}
            isFetching={policiesQuery.isFetching}
            onPageChange={(nextPage) => updateParams({ page: nextPage })}
          />
        </div>
      )}

      <Modal
        open={isCreateOpen}
        title="Create policy"
        description="New policies start as Active with no published version."
        onClose={() => setIsCreateOpen(false)}
      >
        <CreatePolicyForm onSuccess={handleCreated} onCancel={() => setIsCreateOpen(false)} />
      </Modal>
    </section>
  );
}
