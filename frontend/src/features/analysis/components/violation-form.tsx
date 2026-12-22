import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Textarea } from '../../../components/ui/textarea';
import { ANALYSIS_LIMITS } from '../../../contracts/analysis/analysis.contract';
import { normalizeDescription, validateDescription } from '../analysis-format';

export function ViolationForm({ onSubmit, isPending }: { onSubmit: (query: string) => void; isPending: boolean }) {
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const length = normalizeDescription(description).length;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) {
      return;
    }
    const validationError = validateDescription(description);
    setError(validationError);
    if (validationError) {
      return;
    }
    onSubmit(normalizeDescription(description));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-slate-200 bg-white p-6" noValidate>
      <Textarea
        label="Incident description"
        name="query"
        rows={6}
        placeholder="Describe what happened, who was involved and which systems, data or money were affected."
        value={description}
        error={error ?? undefined}
        hint={`${length} / ${ANALYSIS_LIMITS.QUERY_MAX_LENGTH} characters. Do not include passwords or other secrets.`}
        disabled={isPending}
        onChange={(event) => {
          setDescription(event.target.value);
          setError(null);
        }}
      />
      <div className="flex justify-end">
        <Button type="submit" isLoading={isPending} disabled={isPending}>
          Analyse
        </Button>
      </div>
    </form>
  );
}
