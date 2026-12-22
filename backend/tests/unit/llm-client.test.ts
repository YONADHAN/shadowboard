import { APIConnectionError, APIConnectionTimeoutError, APIError } from 'groq-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { LlmError, groqTransport, llmClient, mapProviderError } from '../../src/intelligence/llm-client.js';
import { chatCompletion, enableLlm, setGroqApiKey } from '../helpers/analysis-fixtures.js';

const REQUEST = { system: 'system prompt', user: '{"incident_report":"x"}' };

function providerError(status: number): APIError {
  return APIError.generate(status, { error: { message: 'provider detail' } }, 'provider detail', new Headers());
}

async function failureOf(promise: Promise<unknown>): Promise<LlmError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof LlmError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected the request to fail');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('llmClient.completeJson', () => {
  it('refuses to run without an API key and never reaches the provider', async () => {
    setGroqApiKey(undefined);
    const transport = vi.spyOn(groqTransport, 'createChatCompletion');

    const error = await failureOf(llmClient.completeJson(REQUEST));

    expect(error.reason).toBe('NOT_CONFIGURED');
    expect(transport).not.toHaveBeenCalled();
    expect(llmClient.isConfigured()).toBe(false);
  });

  it('sends the server-configured model, JSON mode and limits and returns content with usage', async () => {
    enableLlm('llama-test');
    const transport = vi.spyOn(groqTransport, 'createChatCompletion').mockResolvedValue(chatCompletion('{"ok":true}', { model: 'llama-test' }));

    const result = await llmClient.completeJson(REQUEST);

    expect(result.content).toBe('{"ok":true}');
    expect(result.model).toBe('llama-test');
    expect(result.usage).toEqual({ promptTokens: 420, completionTokens: 180, totalTokens: 600 });
    const params = transport.mock.calls[0]?.[0];
    expect(params?.model).toBe('llama-test');
    expect(params?.response_format).toEqual({ type: 'json_object' });
    expect(params?.temperature).toBe(env.LLM_TEMPERATURE);
    expect(params?.max_completion_tokens).toBe(env.LLM_MAX_TOKENS);
    expect(params?.messages).toEqual([
      { role: 'system', content: REQUEST.system },
      { role: 'user', content: REQUEST.user },
    ]);
  });

  it.each([
    ['empty content', chatCompletion('   ')],
    ['missing content', chatCompletion(null)],
    ['truncated output', chatCompletion('{"status":', { finishReason: 'length' })],
  ])('rejects %s as an invalid response', async (_label, completion) => {
    enableLlm();
    vi.spyOn(groqTransport, 'createChatCompletion').mockResolvedValue(completion);

    const error = await failureOf(llmClient.completeJson(REQUEST));

    expect(error.reason).toBe('INVALID_RESPONSE');
  });

  it('maps provider failures without exposing provider messages', async () => {
    enableLlm();
    vi.spyOn(groqTransport, 'createChatCompletion').mockRejectedValue(providerError(429));

    const error = await failureOf(llmClient.completeJson(REQUEST));

    expect(error.reason).toBe('RATE_LIMITED');
    expect(error.providerStatus).toBe(429);
    expect(error.message).not.toContain('provider detail');
  });
});

describe('mapProviderError', () => {
  it.each([
    [providerError(429), 'RATE_LIMITED'],
    [providerError(401), 'AUTHENTICATION'],
    [providerError(403), 'AUTHENTICATION'],
    [providerError(408), 'TIMEOUT'],
    [providerError(500), 'UNAVAILABLE'],
    [providerError(503), 'UNAVAILABLE'],
    [providerError(400), 'REQUEST_REJECTED'],
    [providerError(413), 'REQUEST_REJECTED'],
    [providerError(418), 'PROVIDER_ERROR'],
    [new APIConnectionTimeoutError(), 'TIMEOUT'],
    [new APIConnectionError({ message: 'socket hang up' }), 'UNAVAILABLE'],
    [new Error('anything else'), 'PROVIDER_ERROR'],
  ])('maps %s to %s', (error, reason) => {
    expect(mapProviderError(error).reason).toBe(reason);
  });

  it('keeps an existing LlmError unchanged', () => {
    const original = new LlmError('NOT_CONFIGURED', 'missing');
    expect(mapProviderError(original)).toBe(original);
  });
});
