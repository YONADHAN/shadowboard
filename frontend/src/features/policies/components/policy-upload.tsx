import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { FormAlert } from '../../../components/common/form-alert';
import { Button } from '../../../components/ui/button';
import { PDF_UPLOAD_RULES, type UploadPolicyVersionResult } from '../../../contracts/policy/policy.contract';
import { useUploadPolicyVersionMutation } from '../../../hooks/use-policies';
import { getApiErrorMessage } from '../../../lib/utils';
import { formatFileSize, validatePdfFile } from '../policy-validation';

export function PolicyUpload({
  policyId,
  onSuccess,
  onCancel,
}: {
  policyId: string;
  onSuccess: (result: UploadPolicyVersionResult) => void;
  onCancel: () => void;
}) {
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const uploadMutation = useUploadPolicyVersionMutation(policyId);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setFileError(selected ? validatePdfFile(selected) : null);
    setProgress(0);
    uploadMutation.reset();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploadMutation.isPending) {
      return;
    }
    const error = validatePdfFile(file);
    setFileError(error);
    if (error || !file) {
      return;
    }
    setProgress(0);
    uploadMutation.mutate({ file, onProgress: setProgress }, { onSuccess });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormAlert tone="info">
        The PDF is stored and queued for ingestion. The new version becomes current and searchable only after processing finishes
        successfully.
      </FormAlert>
      {uploadMutation.isError && <FormAlert>{getApiErrorMessage(uploadMutation.error)}</FormAlert>}
      <div className="space-y-1">
        <label htmlFor={inputId} className="block text-sm font-medium text-slate-700">
          Policy document (PDF)
        </label>
        <input
          id={inputId}
          name="file"
          type="file"
          accept={PDF_UPLOAD_RULES.ACCEPT}
          aria-invalid={fileError ? true : undefined}
          aria-describedby={`${inputId}-hint`}
          disabled={uploadMutation.isPending}
          onChange={handleFileChange}
          className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-900 hover:file:bg-slate-200"
        />
        <p id={`${inputId}-hint`} className="text-xs text-slate-500">
          PDF with selectable text, up to {PDF_UPLOAD_RULES.MAX_SIZE_MB} MB. Scanned documents are not supported yet.
        </p>
        {file && !fileError && (
          <p className="text-xs text-slate-600">
            {file.name} · {formatFileSize(file.size)}
          </p>
        )}
        {fileError && (
          <p role="alert" className="text-xs text-red-600">
            {fileError}
          </p>
        )}
      </div>
      {uploadMutation.isPending && (
        <div className="space-y-1">
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div className="h-full bg-slate-900 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-xs text-slate-600">{progress < 100 ? `Uploading… ${progress}%` : 'Verifying document…'}</p>
        </div>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={uploadMutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={uploadMutation.isPending}>
          Upload PDF
        </Button>
      </div>
    </form>
  );
}
