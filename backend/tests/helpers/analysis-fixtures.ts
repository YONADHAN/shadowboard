import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from 'groq-sdk/resources/chat/completions';
import { vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { groqTransport } from '../../src/intelligence/llm-client.js';

export interface PromptEvidenceItem {
  evidenceId: string;
  policyTitle: string;
  policyVersion: number;
  clauseIdentifier: string | null;
  sectionTitle: string | null;
  pages: string;
  content: string;
}

export interface PromptPayload {
  task: string;
  incident_report: string;
  evidence: PromptEvidenceItem[];
}

export function setGroqApiKey(value: string | undefined): void {
  if (!Object.hasOwn(env, 'GROQ_API_KEY')) {
    Object.assign(env, { GROQ_API_KEY: undefined });
  }
  vi.spyOn(env, 'GROQ_API_KEY', 'get').mockReturnValue(value);
}

export function enableLlm(model = 'test-model'): void {
  setGroqApiKey('test-key-not-real');
  vi.spyOn(env, 'GROQ_MODEL', 'get').mockReturnValue(model);
}

export function chatCompletion(content: string | null, overrides: { finishReason?: string; model?: string } = {}): ChatCompletion {
  return {
    id: 'chatcmpl-test',
    object: 'chat.completion',
    created: 0,
    model: overrides.model ?? 'test-model',
    choices: [
      {
        index: 0,
        finish_reason: (overrides.finishReason ?? 'stop') as 'stop',
        logprobs: null,
        message: { role: 'assistant', content },
      },
    ],
    usage: { prompt_tokens: 420, completion_tokens: 180, total_tokens: 600 },
  } as ChatCompletion;
}

export function promptPayloadOf(params: ChatCompletionCreateParamsNonStreaming): PromptPayload {
  const user = params.messages.find((message) => message.role === 'user');
  if (!user || typeof user.content !== 'string') {
    throw new Error('Prompt has no user message');
  }
  return JSON.parse(user.content) as PromptPayload;
}

export function mockGroq(respond: (payload: PromptPayload, params: ChatCompletionCreateParamsNonStreaming) => unknown) {
  return vi.spyOn(groqTransport, 'createChatCompletion').mockImplementation(async (params) => {
    const output: unknown = await respond(promptPayloadOf(params), params);
    return chatCompletion(typeof output === 'string' ? output : JSON.stringify(output));
  });
}

export function mockGroqError(error: unknown) {
  return vi.spyOn(groqTransport, 'createChatCompletion').mockRejectedValue(error);
}

export function findEvidence(payload: PromptPayload, clause: string): PromptEvidenceItem {
  const item = payload.evidence.find((evidence) => (evidence.clauseIdentifier ?? '').split(',').map((part) => part.trim()).includes(clause));
  if (!item) {
    throw new Error(`Evidence for ${clause} was not supplied to the prompt`);
  }
  return item;
}

export function violationFor(item: PromptEvidenceItem, clause: string, quote: string) {
  return {
    evidenceId: item.evidenceId,
    clauseIdentifier: clause,
    policyTitle: item.policyTitle,
    policyVersion: item.policyVersion,
    explanation: 'The report describes sharing a password, which this clause prohibits.',
    evidence: quote,
  };
}

export function potentialViolationOutput(violations: unknown[]) {
  return {
    status: 'POTENTIAL_VIOLATION',
    summary: 'The reported conduct appears to conflict with the password confidentiality rule.',
    riskLevel: 'HIGH',
    violations,
    recommendedActions: [{ action: 'Reset the affected credentials.', reason: 'Shared credentials may already be compromised.' }],
    missingInformation: ['Whether the colleague used the credentials.'],
    limitations: ['Based only on the reported description.'],
  };
}
