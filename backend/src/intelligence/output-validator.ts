import { z } from 'zod';
import { ANALYSIS, ANALYSIS_STATUSES, RISK_LEVELS } from '../config/constants.js';

const NON_VIOLATION_RISK_LEVELS: readonly string[] = ['LOW', 'UNDETERMINED'];

const text = (max: number) => z.string().trim().min(1).max(max);

const violationSchema = z.object({
  evidenceId: z.string().trim().toUpperCase().regex(/^E\d{1,3}$/),
  explanation: text(ANALYSIS.TEXT_MAX_LENGTH),
});

const recommendationSchema = z.object({
  action: text(ANALYSIS.TEXT_MAX_LENGTH),
  reason: text(ANALYSIS.TEXT_MAX_LENGTH),
});

export const analysisOutputSchema = z
  .object({
    status: z.enum(ANALYSIS_STATUSES),
    summary: text(ANALYSIS.SUMMARY_MAX_LENGTH),
    riskLevel: z.enum(RISK_LEVELS),
    violations: z.array(violationSchema).max(ANALYSIS.MAX_VIOLATIONS),
    recommendedActions: z.array(recommendationSchema).max(ANALYSIS.MAX_RECOMMENDATIONS),
    missingInformation: z.array(text(ANALYSIS.TEXT_MAX_LENGTH)).max(ANALYSIS.MAX_LIST_ITEMS),
    limitations: z.array(text(ANALYSIS.TEXT_MAX_LENGTH)).max(ANALYSIS.MAX_LIST_ITEMS),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'POTENTIAL_VIOLATION' && value.violations.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['violations'], message: 'POTENTIAL_VIOLATION requires at least one violation' });
    }
    if (value.status !== 'POTENTIAL_VIOLATION' && value.violations.length > 0) {
      ctx.addIssue({ code: 'custom', path: ['violations'], message: 'Only POTENTIAL_VIOLATION may list violations' });
    }
    if ((value.status === 'NO_POLICY_VIOLATION_IDENTIFIED' || value.status === 'ANALYSIS_COMPLETED') && !NON_VIOLATION_RISK_LEVELS.includes(value.riskLevel)) {
      ctx.addIssue({ code: 'custom', path: ['riskLevel'], message: `${value.status} requires riskLevel LOW or UNDETERMINED` });
    }
    if (value.status === 'INSUFFICIENT_INFORMATION' && value.riskLevel !== 'UNDETERMINED') {
      ctx.addIssue({ code: 'custom', path: ['riskLevel'], message: 'INSUFFICIENT_INFORMATION requires riskLevel UNDETERMINED' });
    }
  });

export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;
export type AnalysisViolationOutput = AnalysisOutput['violations'][number];

export type OutputValidation =
  | { valid: true; output: AnalysisOutput }
  | { valid: false; reason: 'INVALID_JSON' | 'SCHEMA_MISMATCH'; issues: string[] };

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1] ?? trimmed;
}

export function parseAnalysisOutput(raw: string): OutputValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(raw));
  } catch {
    return { valid: false, reason: 'INVALID_JSON', issues: ['Response is not valid JSON'] };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { valid: false, reason: 'INVALID_JSON', issues: ['Response is not a JSON object'] };
  }
  const result = analysisOutputSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues.slice(0, 10).map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.code}`);
    return { valid: false, reason: 'SCHEMA_MISMATCH', issues };
  }
  return { valid: true, output: result.data };
}
