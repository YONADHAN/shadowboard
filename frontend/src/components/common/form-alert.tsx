import type { ReactNode } from 'react';

const toneClasses = {
  error: 'border-red-200 bg-red-50 text-red-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  info: 'border-slate-200 bg-slate-50 text-slate-700',
} as const;

export function FormAlert({ tone = 'error', children }: { tone?: keyof typeof toneClasses; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-sm ${toneClasses[tone]}`}>
      {children}
    </div>
  );
}
