import { PDF_UPLOAD_RULES, POLICY_LIMITS, type PolicyCategory } from '../../contracts/policy/policy.contract';

export type PolicyFormValues = { title: string; description: string; category: PolicyCategory | '' };
export type PolicyFieldErrors = Partial<Record<keyof PolicyFormValues, string>>;

export function validatePolicyForm(values: PolicyFormValues): PolicyFieldErrors {
  const errors: PolicyFieldErrors = {};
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

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}

export function serverPolicyFieldErrors(details: Array<{ field?: string; message: string }> | undefined): PolicyFieldErrors {
  const errors: PolicyFieldErrors = {};
  for (const detail of details ?? []) {
    if (detail.field === 'title' || detail.field === 'description' || detail.field === 'category') {
      errors[detail.field] ??= detail.message;
    }
  }
  return errors;
}

export function validatePdfFile(file: File | null): string | null {
  if (!file) {
    return 'Choose a PDF file to upload';
  }
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return 'Only PDF files can be uploaded';
  }
  if (!(PDF_UPLOAD_RULES.ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return 'The selected file is not a PDF';
  }
  if (file.size === 0) {
    return 'The selected file is empty';
  }
  if (file.size > PDF_UPLOAD_RULES.MAX_SIZE_MB * 1024 * 1024) {
    return `The file must be ${PDF_UPLOAD_RULES.MAX_SIZE_MB} MB or smaller`;
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
