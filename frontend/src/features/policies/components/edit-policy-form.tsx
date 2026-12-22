import { useState, type FormEvent } from 'react';
import { FormAlert } from '../../../components/common/form-alert';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { Textarea } from '../../../components/ui/textarea';
import {
  POLICY_CATEGORIES,
  POLICY_LIMITS,
  type Policy,
  type PolicyCategory,
  type UpdatePolicyRequest,
} from '../../../contracts/policy/policy.contract';
import { useUpdatePolicyMutation } from '../../../hooks/use-policies';
import { getApiError, getApiErrorMessage } from '../../../lib/utils';
import { formatCategory } from '../policy-format';
import {
  hasErrors,
  serverPolicyFieldErrors,
  validatePolicyForm,
  type PolicyFieldErrors,
  type PolicyFormValues,
} from '../policy-validation';

const CATEGORY_OPTIONS = POLICY_CATEGORIES.map((category) => ({ value: category, label: formatCategory(category) }));

function buildChanges(policy: Policy, values: PolicyFormValues): UpdatePolicyRequest {
  const changes: UpdatePolicyRequest = {};
  const title = values.title.trim();
  const description = values.description.trim() || null;
  if (title !== policy.title) {
    changes.title = title;
  }
  if (description !== policy.description) {
    changes.description = description;
  }
  if (values.category && values.category !== policy.category) {
    changes.category = values.category;
  }
  return changes;
}

export function EditPolicyForm({
  policy,
  onSuccess,
  onCancel,
}: {
  policy: Policy;
  onSuccess: (policy: Policy) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<PolicyFormValues>({
    title: policy.title,
    description: policy.description ?? '',
    category: policy.category,
  });
  const [fieldErrors, setFieldErrors] = useState<PolicyFieldErrors>({});
  const [noChanges, setNoChanges] = useState(false);
  const updateMutation = useUpdatePolicyMutation(policy.id);
  const serverFieldErrors = serverPolicyFieldErrors(getApiError(updateMutation.error)?.details);

  function update<K extends keyof PolicyFormValues>(field: K, value: PolicyFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setNoChanges(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (updateMutation.isPending) {
      return;
    }
    const errors = validatePolicyForm(values);
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      return;
    }
    const changes = buildChanges(policy, values);
    if (Object.keys(changes).length === 0) {
      setNoChanges(true);
      return;
    }
    updateMutation.mutate(changes, { onSuccess });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {updateMutation.isError && <FormAlert>{getApiErrorMessage(updateMutation.error)}</FormAlert>}
      {noChanges && <FormAlert tone="info">Nothing has changed yet.</FormAlert>}
      <Input
        label="Title"
        name="title"
        required
        maxLength={POLICY_LIMITS.TITLE_MAX_LENGTH}
        value={values.title}
        error={fieldErrors.title ?? serverFieldErrors.title}
        onChange={(event) => update('title', event.target.value)}
      />
      <Textarea
        label="Description"
        name="description"
        hint="Optional"
        value={values.description}
        error={fieldErrors.description ?? serverFieldErrors.description}
        onChange={(event) => update('description', event.target.value)}
      />
      <Select
        label="Category"
        name="category"
        required
        options={CATEGORY_OPTIONS}
        value={values.category}
        error={fieldErrors.category ?? serverFieldErrors.category}
        onChange={(event) => update('category', event.target.value as PolicyCategory | '')}
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={updateMutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={updateMutation.isPending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
