import type { FastifyInstance } from 'fastify';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { policyService } from '../../src/services/policy.service.js';
import { EMPLOYEE_CODE_OF_CONDUCT, FINANCIAL_COMPLIANCE_POLICY, INFORMATION_SECURITY_POLICY } from '../evaluation/sample-policies.js';
import { setGroqApiKey } from '../helpers/analysis-fixtures.js';
import { publishTextVersion } from '../helpers/ingestion.js';
import { createTestApp, createVerifiedAdmin, loginOk, registerAndVerify } from '../helpers/test-app.js';

const liveKey = process.env.LIVE_GROQ_API_KEY;
const enabled = process.env.RUN_LIVE_GROQ_TESTS === 'true' && Boolean(liveKey);

let app: FastifyInstance | undefined;

afterAll(async () => {
  vi.restoreAllMocks();
  await app?.close();
});

describe.skipIf(!enabled)('live Groq analysis', () => {
  it('produces a schema-valid analysis whose citations were verified against supplied evidence', async () => {
    setGroqApiKey(liveKey);
    if (process.env.LIVE_GROQ_MODEL) {
      vi.spyOn(env, 'GROQ_MODEL', 'get').mockReturnValue(process.env.LIVE_GROQ_MODEL);
    }
    app = await createTestApp();
    const { userId: adminId } = await createVerifiedAdmin(app, 'admin@example.com');
    await registerAndVerify(app, 'user@example.com');
    for (const sample of [INFORMATION_SECURITY_POLICY, EMPLOYEE_CODE_OF_CONDUCT, FINANCIAL_COMPLIANCE_POLICY]) {
      const policy = policyService.createPolicy({ title: sample.title, description: null, category: sample.category }, adminId);
      const version = policyService.createVersion(policy.id, { original_filename: null, storage_path: null, file_hash: null }, adminId);
      await publishTextVersion(policy.id, version.id, sample.pages);
    }
    const token = (await loginOk(app, 'user@example.com')).accessToken;

    const response = await app.inject({
      method: 'POST',
      url: '/api/analysis',
      headers: { authorization: `Bearer ${token}` },
      payload: { query: 'Employees must never share their passwords or login credentials with colleagues' },
    });

    expect(response.statusCode).toBe(201);
    const data = response.json().data;
    expect(data.decisionSource).toBe('LLM');
    for (const violation of data.violations) {
      const source = data.evidence.find((item: { key: string }) => item.key === violation.evidenceKey);
      expect(source).toBeDefined();
      expect(source.policyVersionId).toBe(violation.policyVersionId);
    }
  }, 60000);
});
