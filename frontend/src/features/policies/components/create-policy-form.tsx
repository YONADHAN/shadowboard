import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { Textarea } from '../../../components/ui/textarea';
import {
  POLICY_CATEGORIES,
  POLICY_LIMITS,
  type CreatePolicyRequest,
  type Policy,
  type PolicyCategory,
} from '../../../contracts/policy/policy.contract';
import { useCreatePolicyMutation } from '../../../hooks/use-policies';
import { getApiError, getApiErrorMessage } from '../../../lib/utils';
import { FormAlert } from '../../../components/common/form-alert';
import { formatCategory } from '../policy-format';

type FormValues = { title: string; description: string; category: PolicyCategory | '' };
type FieldErrors = Partial<Record<keyof FormValues, string>>;

const CATEGORY_OPTIONS = POLICY_CATEGORIES.map((category) => ({ value: category, label: formatCategory(category) }));

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const title = values.title.trim();
  if (!title) {
    errors.title = 'Title is required';
  } else if (title.length > POLICY_LIMITS.TITLE_MAX_LENGTH) {
    errors.title = `Title must be at most ${POLICY_LIMITS.TITLE_MAX_LENGTH} characters`;
  }
  if (values.description.trim().length > POLICY_LIMITS.DESCRIPTION_MAX_LENGTH) {
    errors.description = `Description must be at most ${POLICY_LIMITS.DESCRIPTION_MAX_LENGTH} characters`;
  }
  if (!values.category) {
    errors.category = 'Category is required';
  }
  return errors;
}

export function CreatePolicyForm({ onSuccess, onCancel }: { onSuccess: (policy: Policy) => void; onCancel: () => void }) {
  const [values, setValues] = useState<FormValues>({ title: '', description: '', category: '' });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const createMutation = useCreatePolicyMutation();

  const serverFieldErrors: FieldErrors = {};
  for (const detail of getApiError(createMutation.error)?.details ?? []) {
    if (detail.field === 'title' || detail.field === 'description' || detail.field === 'category') {
      serverFieldErrors[detail.field] ??= detail.message;
    }
  }

  function update<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createMutation.isPending) {
      return;
    }
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean) || !values.category) {
      return;
    }
    const request: CreatePolicyRequest = {
      title: values.title.trim(),
      description: values.description.trim() || null,
      category: values.category,
    };
    createMutation.mutate(request, { onSuccess });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {createMutation.isError && <FormAlert>{getApiErrorMessage(createMutation.error)}</FormAlert>}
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
        placeholder="Select a category"
        options={CATEGORY_OPTIONS}
        value={values.category}
        error={fieldErrors.category ?? serverFieldErrors.category}
        onChange={(event) => update('category', event.target.value as PolicyCategory | '')}
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={createMutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={createMutation.isPending}>
          Create policy
        </Button>
      </div>
    </form>
  );
}
