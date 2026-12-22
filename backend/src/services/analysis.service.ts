import { randomUUID } from 'node:crypto';
import { ANALYSIS, ERROR_CODES, type AnalysisDecisionSource, type AnalysisStatus, type RiskLevel } from '../config/constants.js';
import { runInTransaction } from '../database/connection.js';
import {
  findUnsupportedClauseReferences,
  verifyCitations,
  type CitationRejection,
  type VerifiedViolation,
} from '../intelligence/citation-verifier.js';
import { EVIDENCE_INJECTION_LIMITATION, INJECTION_LIMITATION, containsInstructionPatterns } from '../intelligence/guardrails.js';
import { LlmError, llmClient, type LlmCompletion } from '../intelligence/llm-client.js';
import { parseAnalysisOutput, type AnalysisOutput } from '../intelligence/output-validator.js';
import { buildAnalysisPrompt } from '../intelligence/prompt-builder.js';
import { describeQueryForLogs } from '../intelligence/query-validator.js';
import {
  analysisRepository,
  type AnalysisEvidenceRow,
  type AnalysisRecommendationRow,
  type AnalysisRow,
  type AnalysisViolationRow,
} from '../repositories/analysis.repository.js';
import { chunkRepository } from '../repositories/chunk.repository.js';
import type { ListAnalysesQuery } from '../schemas/analysis.schema.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';
import { evidenceService, type EvidenceBundle, type EvidenceItem } from './evidence.service.js';
import { buildPagination, type PaginationMeta } from './policy.service.js';

export interface AnalysisViolationDto {
  id: string;
  evidenceKey: string;
  clauseIdentifier: string | null;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersion: number;
  pageStart: number;
  pageEnd: number;
  explanation: string;
  evidence: string;
}

export interface AnalysisEvidenceDto {
  key: string;
  policyId: string;
  policyVersionId: string;
  policyTitle: string;
  policyVersion: number;
  sectionTitle: string | null;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  text: string;
}

export interface AnalysisDetailDto {
  id: string;
  query: string;
  status: AnalysisStatus;
  riskLevel: RiskLevel;
  summary: string;
  decisionSource: AnalysisDecisionSource;
  model: string | null;
  promptVersion: string | null;
  violations: AnalysisViolationDto[];
  recommendedActions: Array<{ action: string; reason: string }>;
  missingInformation: string[];
  limitations: string[];
  evidence: AnalysisEvidenceDto[];
  createdAt: string;
  updatedAt: string;
}

export interface AnalysisListItemDto {
  id: string;
  queryPreview: string;
  status: AnalysisStatus;
  riskLevel: RiskLevel;
  summary: string;
  violationCount: number;
  decisionSource: AnalysisDecisionSource;
  createdAt: string;
}

export interface CreateAnalysisContext {
  userId: string;
  requestId?: string;
}

const INSUFFICIENT_SUMMARY =
  'No sufficiently relevant policy evidence was found for this description, so no assessment was made. Nothing in this result indicates whether a policy was or was not breached.';
const INSUFFICIENT_MISSING = [
  'A more specific description of what happened, including the action taken, the system, asset or money involved, and the people\'s roles.',
];
const INSUFFICIENT_LIMITATIONS = [
  'The policy search did not return evidence that passed the relevance check. This can mean that no active policy covers the situation, or that the description uses different wording from the policies.',
];
const QUERY_PREVIEW_LENGTH = 160;

function iso(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

function parseStringArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function toLlmApiError(error: unknown): ApiError {
  const reason = error instanceof LlmError ? error.reason : 'PROVIDER_ERROR';
  if (reason === 'RATE_LIMITED') {
    return new ApiError(429, ERROR_CODES.ANALYSIS_RATE_LIMITED, 'The analysis service is busy. Please try again in a minute.');
  }
  if (reason === 'TIMEOUT') {
    return new ApiError(504, ERROR_CODES.ANALYSIS_TIMEOUT, 'The analysis took too long to complete. Please try again.');
  }
  if (reason === 'INVALID_RESPONSE') {
    return new ApiError(502, ERROR_CODES.ANALYSIS_INVALID_OUTPUT, 'The analysis could not be completed reliably. Please try again.');
  }
  return new ApiError(503, ERROR_CODES.ANALYSIS_UNAVAILABLE, 'The analysis service is temporarily unavailable. Please try again later.');
}

function invalidOutputError(): ApiError {
  return new ApiError(502, ERROR_CODES.ANALYSIS_INVALID_OUTPUT, 'The analysis could not be completed reliably. Please try again.');
}

function citationFailedError(): ApiError {
  return new ApiError(502, ERROR_CODES.ANALYSIS_CITATION_FAILED, 'The analysis cited policy text that could not be verified, so it was discarded. Please try again.');
}

function evidenceChangedError(): ApiError {
  return new ApiError(
    409,
    ERROR_CODES.ANALYSIS_EVIDENCE_CHANGED,
    'A policy used in this analysis was updated or removed while it was running. Please submit the analysis again.',
  );
}

function evidenceRows(analysisId: string, items: EvidenceItem[], now: number): AnalysisEvidenceRow[] {
  return items.map((item, position) => ({
    id: randomUUID(),
    analysis_id: analysisId,
    evidence_key: item.evidenceId,
    position,
    chunk_id: item.chunkId,
    policy_id: item.policyId,
    policy_version_id: item.policyVersionId,
    policy_title: item.policyTitle,
    policy_version_number: item.policyVersionNumber,
    section_title: item.sectionTitle,
    clause_identifier: item.clauseIdentifier,
    page_start: item.pageStart,
    page_end: item.pageEnd,
    evidence_snapshot: item.content,
    created_at: now,
  }));
}

function violationRows(analysisId: string, violations: VerifiedViolation[], evidence: AnalysisEvidenceRow[], now: number): AnalysisViolationRow[] {
  const byKey = new Map(evidence.map((row) => [row.evidence_key, row]));
  return violations.flatMap((violation, position) => {
    const source = byKey.get(violation.evidenceId);
    if (!source) {
      return [];
    }
    return [
      {
        id: randomUUID(),
        analysis_id: analysisId,
        evidence_id: source.id,
        position,
        clause_identifier: violation.clauseIdentifier,
        explanation: violation.explanation,
        evidence: violation.evidence,
        created_at: now,
      },
    ];
  });
}

function recommendationRows(analysisId: string, output: AnalysisOutput, now: number): AnalysisRecommendationRow[] {
  return output.recommendedActions.map((item, position) => ({
    id: randomUUID(),
    analysis_id: analysisId,
    position,
    action: item.action,
    reason: item.reason,
    created_at: now,
  }));
}

function assertEvidenceStillEligible(items: EvidenceItem[]): void {
  const chunkIds = [...new Set(items.map((item) => item.chunkId))];
  const eligible = new Map(chunkRepository.findEligibleEvidence(chunkIds).map((row) => [row.chunk_id, row]));
  for (const item of items) {
    const row = eligible.get(item.chunkId);
    if (!row || row.policy_version_id !== item.policyVersionId) {
      throw evidenceChangedError();
    }
  }
}

function buildLimitations(
  output: AnalysisOutput,
  rejected: CitationRejection[],
  injectionSuspected: boolean,
  evidenceInjectionSuspected: boolean,
): string[] {
  const limitations = [...output.limitations];
  if (rejected.length > 0) {
    limitations.push(
      `${rejected.length} cited item${rejected.length === 1 ? '' : 's'} could not be verified against the supplied policy text and ${rejected.length === 1 ? 'was' : 'were'} removed.`,
    );
  }
  if (injectionSuspected && !limitations.some((item) => /instruction/i.test(item))) {
    limitations.push(INJECTION_LIMITATION);
  }
  if (evidenceInjectionSuspected) {
    limitations.push(EVIDENCE_INJECTION_LIMITATION);
  }
  return limitations.slice(0, ANALYSIS.MAX_LIST_ITEMS + 2);
}

async function requestCompletion(bundle: EvidenceBundle, requestId: string | undefined): Promise<LlmCompletion> {
  const prompt = buildAnalysisPrompt(bundle.query, bundle.evidence);
  try {
    return await llmClient.completeJson({ system: prompt.system, user: prompt.user, requestId });
  } catch (error) {
    const mapped = toLlmApiError(error);
    logger.warn(
      {
        requestId,
        outcome: 'LLM_FAILED',
        failureCategory: 'LLM',
        llmFailure: error instanceof LlmError ? error.reason : 'UNKNOWN',
        providerStatus: error instanceof LlmError ? error.providerStatus : null,
        model: llmClient.modelName(),
      },
      'Analysis language model request failed',
    );
    throw mapped;
  }
}

function toDetail(row: AnalysisRow): AnalysisDetailDto {
  const evidence = analysisRepository.findEvidence(row.id);
  const evidenceById = new Map(evidence.map((item) => [item.id, item]));
  const violations = analysisRepository.findViolations(row.id).flatMap((violation) => {
    const source = evidenceById.get(violation.evidence_id);
    if (!source) {
      return [];
    }
    return [
      {
        id: violation.id,
        evidenceKey: source.evidence_key,
        clauseIdentifier: violation.clause_identifier,
        policyId: source.policy_id,
        policyVersionId: source.policy_version_id,
        policyTitle: source.policy_title,
        policyVersion: source.policy_version_number,
        pageStart: source.page_start,
        pageEnd: source.page_end,
        explanation: violation.explanation,
        evidence: violation.evidence,
      },
    ];
  });
  return {
    id: row.id,
    query: row.query,
    status: row.status,
    riskLevel: row.risk_level,
    summary: row.summary,
    decisionSource: row.decision_source,
    model: row.llm_model,
    promptVersion: row.prompt_version,
    violations,
    recommendedActions: analysisRepository.findRecommendations(row.id).map((item) => ({ action: item.action, reason: item.reason })),
    missingInformation: parseStringArray(row.missing_information),
    limitations: parseStringArray(row.limitations),
    evidence: evidence.map((item) => ({
      key: item.evidence_key,
      policyId: item.policy_id,
      policyVersionId: item.policy_version_id,
      policyTitle: item.policy_title,
      policyVersion: item.policy_version_number,
      sectionTitle: item.section_title,
      clauseIdentifier: item.clause_identifier,
      pageStart: item.page_start,
      pageEnd: item.page_end,
      text: item.evidence_snapshot,
    })),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function saveInsufficient(context: CreateAnalysisContext, query: string): AnalysisRow {
  const now = Date.now();
  const analysis: AnalysisRow = {
    id: randomUUID(),
    user_id: context.userId,
    query,
    status: 'INSUFFICIENT_INFORMATION',
    summary: INSUFFICIENT_SUMMARY,
    risk_level: 'UNDETERMINED',
    decision_source: 'RETRIEVAL_GATE',
    missing_information: JSON.stringify(INSUFFICIENT_MISSING),
    limitations: JSON.stringify(INSUFFICIENT_LIMITATIONS),
    llm_model: null,
    prompt_version: null,
    created_at: now,
    updated_at: now,
  };
  runInTransaction(() => analysisRepository.insert({ analysis, evidence: [], violations: [], recommendations: [] }));
  return analysis;
}

export const analysisService = {
  async create(rawQuery: string, context: CreateAnalysisContext): Promise<AnalysisDetailDto> {
    const startedAt = performance.now();
    const requestId = context.requestId;
    let bundle: EvidenceBundle;
    try {
      bundle = await evidenceService.gather(rawQuery, { requestId });
    } catch (error) {
      if (error instanceof ApiError && error.code === ERROR_CODES.RETRIEVAL_UNAVAILABLE) {
        logger.error(
          { requestId, outcome: 'RETRIEVAL_UNAVAILABLE', failureCategory: 'RETRIEVAL', durationMs: Math.round(performance.now() - startedAt) },
          'Analysis failed because policy retrieval was unavailable',
        );
      }
      throw error;
    }
    const query = bundle.query;
    const baseLog = {
      requestId,
      ...describeQueryForLogs(query),
      retrievalDurationMs: bundle.retrieval.durationMs,
      queryUnderstandingDurationMs: bundle.retrieval.queryUnderstandingDurationMs,
      embeddingDurationMs: bundle.retrieval.embeddingDurationMs,
      bm25DurationMs: bundle.retrieval.bm25DurationMs,
      vectorDurationMs: bundle.retrieval.vectorDurationMs,
      fusionDurationMs: bundle.retrieval.fusionDurationMs,
      gateDurationMs: bundle.retrieval.gateDurationMs,
      gateRejectedCount: bundle.retrieval.gateRejectedCount,
      selectionDurationMs: bundle.selectionDurationMs,
      skippedEvidenceCount: bundle.skipped.length,
      gateReason: bundle.gateReason,
      rerankStatus: bundle.rerank.status,
      rerankDurationMs: bundle.rerank.durationMs,
      selectedEvidenceCount: bundle.selected.length,
      promptEvidenceCount: bundle.evidence.length,
      queryVariantCount: bundle.retrieval.queryVariantCount,
      selectedEvidenceTokens: bundle.totalTokens,
    };

    if (bundle.status !== 'EVIDENCE_FOUND' || bundle.evidence.length === 0) {
      const saved = saveInsufficient(context, query);
      logger.info(
        { ...baseLog, analysisId: saved.id, outcome: 'INSUFFICIENT_EVIDENCE', abstentionReason: bundle.gateReason, durationMs: Math.round(performance.now() - startedAt) },
        'Analysis completed without language model',
      );
      return toDetail(saved);
    }

    if (!llmClient.isConfigured()) {
      logger.error({ ...baseLog, outcome: 'LLM_NOT_CONFIGURED', failureCategory: 'LLM' }, 'Analysis language model is not configured');
      throw toLlmApiError(new LlmError('NOT_CONFIGURED', 'The language model provider is not configured'));
    }

    const injectionSuspected = containsInstructionPatterns(query);
    const evidenceInjectionSuspected = bundle.evidence.some((item) => containsInstructionPatterns(item.content));
    const completion = await requestCompletion(bundle, requestId);
    const llmLog = {
      ...baseLog,
      model: completion.model,
      llmDurationMs: completion.durationMs,
      promptTokens: completion.usage?.promptTokens ?? null,
      completionTokens: completion.usage?.completionTokens ?? null,
      totalTokens: completion.usage?.totalTokens ?? null,
      injectionSuspected,
      evidenceInjectionSuspected,
    };

    const parsed = parseAnalysisOutput(completion.content);
    if (!parsed.valid) {
      logger.warn({ ...llmLog, outcome: parsed.reason, failureCategory: 'MODEL_OUTPUT', validationIssues: parsed.issues }, 'Analysis output failed validation');
      throw invalidOutputError();
    }
    const output = parsed.output;
    const citationStartedAt = performance.now();
    const citations = verifyCitations(output.violations, bundle.evidence);
    const unsupportedReferences = findUnsupportedClauseReferences(
      [
        output.summary,
        ...output.recommendedActions.flatMap((item) => [item.action, item.reason]),
        ...output.missingInformation,
        ...output.limitations,
      ],
      bundle.evidence,
    );
    const citationLog = {
      ...llmLog,
      citationVerificationDurationMs: Math.round((performance.now() - citationStartedAt) * 100) / 100,
      unsupportedClauseReferenceCount: unsupportedReferences.length,
      citedCount: output.violations.length,
      verifiedCitationCount: citations.verified.length,
      rejectedCitations: citations.rejected.map((item) => ({ evidenceId: item.evidenceId, reason: item.reason })),
      duplicateCitationCount: citations.duplicateCount,
    };
    if (unsupportedReferences.length > 0) {
      logger.warn({ ...citationLog, outcome: 'UNSUPPORTED_CLAUSE_REFERENCE', failureCategory: 'CITATION' }, 'Analysis mentioned clauses that were not supplied as evidence');
      throw invalidOutputError();
    }
    if (output.status === 'POTENTIAL_VIOLATION' && citations.verified.length === 0) {
      logger.warn({ ...citationLog, outcome: 'CITATION_VALIDATION_FAILED', failureCategory: 'CITATION' }, 'Analysis citations could not be verified');
      throw citationFailedError();
    }

    const now = Date.now();
    const analysisId = randomUUID();
    const analysis: AnalysisRow = {
      id: analysisId,
      user_id: context.userId,
      query,
      status: output.status,
      summary: output.summary,
      risk_level: output.riskLevel,
      decision_source: 'LLM',
      missing_information: JSON.stringify(output.missingInformation),
      limitations: JSON.stringify(buildLimitations(output, citations.rejected, injectionSuspected, evidenceInjectionSuspected)),
      llm_model: completion.model,
      prompt_version: ANALYSIS.PROMPT_VERSION,
      created_at: now,
      updated_at: now,
    };
    const evidence = evidenceRows(analysisId, bundle.evidence, now);
    try {
      runInTransaction(() => {
        assertEvidenceStillEligible(bundle.evidence);
        analysisRepository.insert({
          analysis,
          evidence,
          violations: violationRows(analysisId, citations.verified, evidence, now),
          recommendations: recommendationRows(analysisId, output, now),
        });
      });
    } catch (error) {
      const outcome = error instanceof ApiError && error.code === ERROR_CODES.ANALYSIS_EVIDENCE_CHANGED ? 'EVIDENCE_CHANGED' : 'PERSISTENCE_FAILED';
      logger.error({ ...citationLog, analysisId, outcome, failureCategory: 'PERSISTENCE', err: error instanceof ApiError ? undefined : error }, 'Analysis could not be saved');
      throw error;
    }

    logger.info(
      { ...citationLog, analysisId, status: output.status, riskLevel: output.riskLevel, outcome: 'SAVED', durationMs: Math.round(performance.now() - startedAt) },
      'Analysis completed',
    );
    return toDetail(analysis);
  },

  getForUser(id: string, userId: string): AnalysisDetailDto {
    const row = analysisRepository.findByIdForUser(id, userId);
    if (!row) {
      throw new ApiError(404, ERROR_CODES.ANALYSIS_NOT_FOUND, 'Analysis not found');
    }
    return toDetail(row);
  },

  listForUser(userId: string, query: ListAnalysesQuery): { items: AnalysisListItemDto[]; pagination: PaginationMeta } {
    const { rows, total } = analysisRepository.listForUser({
      userId,
      status: query.status,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        queryPreview: row.query.length > QUERY_PREVIEW_LENGTH ? `${row.query.slice(0, QUERY_PREVIEW_LENGTH - 1)}…` : row.query,
        status: row.status,
        riskLevel: row.risk_level,
        summary: row.summary,
        violationCount: row.violation_count,
        decisionSource: row.decision_source,
        createdAt: iso(row.created_at),
      })),
      pagination: buildPagination(query.page, query.limit, total),
    };
  },
};
