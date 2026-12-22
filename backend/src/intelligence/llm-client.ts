import Groq, { APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError } from 'groq-sdk';
import type { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from 'groq-sdk/resources/chat/completions';
import { env } from '../config/env.js';

export type LlmErrorReason =
  | 'NOT_CONFIGURED'
  | 'TIMEOUT'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'AUTHENTICATION'
  | 'REQUEST_REJECTED'
  | 'INVALID_RESPONSE'
  | 'PROVIDER_ERROR';

export class LlmError extends Error {
  readonly reason: LlmErrorReason;
  readonly providerStatus: number | null;

  constructor(reason: LlmErrorReason, message: string, providerStatus: number | null = null) {
    super(message);
    this.name = 'LlmError';
    this.reason = reason;
    this.providerStatus = providerStatus;
  }
}

export interface LlmRequest {
  system: string;
  user: string;
  requestId?: string;
}

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LlmCompletion {
  content: string;
  model: string;
  usage: LlmUsage | null;
  finishReason: string | null;
  durationMs: number;
}

let groqClient: Groq | null = null;

function getGroqClient(apiKey: string): Groq {
  if (!groqClient) {
    groqClient = new Groq({ apiKey, timeout: env.LLM_TIMEOUT_MS, maxRetries: env.LLM_MAX_RETRIES });
  }
  return groqClient;
}

export const groqTransport = {
  async createChatCompletion(params: ChatCompletionCreateParamsNonStreaming): Promise<ChatCompletion> {
    const apiKey = env.GROQ_API_KEY;
    if (!apiKey) {
      throw new LlmError('NOT_CONFIGURED', 'The language model provider is not configured');
    }
    return getGroqClient(apiKey).chat.completions.create(params);
  },
};

export function mapProviderError(error: unknown): LlmError {
  if (error instanceof LlmError) {
    return error;
  }
  if (error instanceof APIConnectionTimeoutError || error instanceof APIUserAbortError) {
    return new LlmError('TIMEOUT', 'The language model did not respond in time');
  }
  if (error instanceof APIConnectionError) {
    return new LlmError('UNAVAILABLE', 'The language model provider could not be reached');
  }
  if (error instanceof APIError) {
    const status = typeof error.status === 'number' ? error.status : null;
    if (status === 429) {
      return new LlmError('RATE_LIMITED', 'The language model provider is rate limiting requests', status);
    }
    if (status === 401 || status === 403) {
      return new LlmError('AUTHENTICATION', 'The language model provider rejected the credentials', status);
    }
    if (status === 408 || status === 504) {
      return new LlmError('TIMEOUT', 'The language model did not respond in time', status);
    }
    if (status !== null && status >= 500) {
      return new LlmError('UNAVAILABLE', 'The language model provider is unavailable', status);
    }
    if (status === 400 || status === 404 || status === 413 || status === 422) {
      return new LlmError('REQUEST_REJECTED', 'The language model provider rejected the request', status);
    }
    return new LlmError('PROVIDER_ERROR', 'The language model provider returned an error', status);
  }
  return new LlmError('PROVIDER_ERROR', 'The language model request failed');
}

export const llmClient = {
  isConfigured(): boolean {
    return Boolean(env.GROQ_API_KEY);
  },

  modelName(): string {
    return env.GROQ_MODEL;
  },

  async completeJson(request: LlmRequest): Promise<LlmCompletion> {
    if (!llmClient.isConfigured()) {
      throw new LlmError('NOT_CONFIGURED', 'The language model provider is not configured');
    }
    const startedAt = performance.now();
    let completion: ChatCompletion;
    try {
      completion = await groqTransport.createChatCompletion({
        model: env.GROQ_MODEL,
        temperature: env.LLM_TEMPERATURE,
        max_completion_tokens: env.LLM_MAX_TOKENS,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
      });
    } catch (error) {
      throw mapProviderError(error);
    }
    const durationMs = Math.round(performance.now() - startedAt);
    const choice = completion.choices[0];
    const content = choice?.message.content;
    if (!choice || typeof content !== 'string' || content.trim().length === 0) {
      throw new LlmError('INVALID_RESPONSE', 'The language model returned an empty response');
    }
    if (choice.finish_reason === 'length') {
      throw new LlmError('INVALID_RESPONSE', 'The language model response was truncated');
    }
    return {
      content,
      model: completion.model || env.GROQ_MODEL,
      usage: completion.usage
        ? {
            promptTokens: completion.usage.prompt_tokens,
            completionTokens: completion.usage.completion_tokens,
            totalTokens: completion.usage.total_tokens,
          }
        : null,
      finishReason: choice.finish_reason ?? null,
      durationMs,
    };
  },
};
