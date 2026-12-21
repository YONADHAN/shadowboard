import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { POLICY_LIMITS, type PolicyVersion } from '../../../contracts/policy/policy.contract';
import { useCreatePolicyVersionMutation } from '../../../hooks/use-policies';
import { getApiError, getApiErrorMessage } from '../../../lib/utils';
import { FormAlert } from '../../../components/common/form-alert';

type FormValues = { originalFilename: string; storagePath: string; fileHash: string };
type FieldErrors = Partial<Record<keyof FormValues, string>>;

const SERVER_FIELD_MAP: Record<string, keyof FormValues> = {
  original_filename: 'originalFilename',
  storage_path: 'storagePath',
  file_hash: 'fileHash',
};

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const filename = values.originalFilename.trim();
  if (!filename) {
    errors.originalFilename = 'Filename is required';
  } else if (filename.length > POLICY_LIMITS.FILENAME_MAX_LENGTH) {
    errors.originalFilename = `Filename must be at most ${POLICY_LIMITS.FILENAME_MAX_LENGTH} characters`;
  } else if (/[\\/]/.test(filename)) {
    errors.originalFilename = 'Filename must not contain path separators';
  }
  const storagePath = values.storagePath.trim();
  if (storagePath && (storagePath.startsWith('/') || storagePath.split('/').includes('..'))) {
    errors.storagePath = 'Storage path must be relative and must not traverse directories';
  }
  const fileHash = values.fileHash.trim();
  if (fileHash && !/^[A-Fa-f0-9]{64}$/.test(fileHash)) {
    errors.fileHash = 'File hash must be a 64-character SHA-256 hex digest';
  }
  return errors;
}

export function PolicyUpload({
  policyId,
  onSuccess,
  onCancel,
}: {
  policyId: string;
  onSuccess: (version: PolicyVersion) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<FormValues>({ originalFilename: '', storagePath: '', fileHash: '' });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const createVersionMutation = useCreatePolicyVersionMutation(policyId);

  const serverFieldErrors: FieldErrors = {};
  for (const detail of getApiError(createVersionMutation.error)?.details ?? []) {
    const field = detail.field ? SERVER_FIELD_MAP[detail.field] : undefined;
    if (field) {
      serverFieldErrors[field] ??= detail.message;
    }
  }

  function update(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createVersionMutation.isPending) {
      return;
    }
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) {
      return;
    }
    createVersionMutation.mutate(
      {
        original_filename: values.originalFilename.trim(),
        storage_path: values.storagePath.trim() || null,
        file_hash: values.fileHash.trim().toLowerCase() || null,
      },
      { onSuccess },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormAlert tone="info">
        File upload and ingestion are not available yet. This records version metadata only; the version stays PENDING and is not
        published or searchable.
      </FormAlert>
      {createVersionMutation.isError && <FormAlert>{getApiErrorMessage(createVersionMutation.error)}</FormAlert>}
      <Input
        label="Original filename"
        name="originalFilename"
        placeholder="information-security-v2.pdf"
        required
        value={values.originalFilename}
        error={fieldErrors.originalFilename ?? serverFieldErrors.originalFilename}
        onChange={(event) => update('originalFilename', event.target.value)}
      />
      <Input
        label="Storage path"
        name="storagePath"
        hint="Optional relative path"
        value={values.storagePath}
        error={fieldErrors.storagePath ?? serverFieldErrors.storagePath}
        onChange={(event) => update('storagePath', event.target.value)}
      />
      <Input
        label="File hash (SHA-256)"
        name="fileHash"
        hint="Optional"
        value={values.fileHash}
        error={fieldErrors.fileHash ?? serverFieldErrors.fileHash}
        onChange={(event) => update('fileHash', event.target.value)}
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={createVersionMutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={createVersionMutation.isPending}>
          Create version
        </Button>
      </div>
    </form>
  );
}
