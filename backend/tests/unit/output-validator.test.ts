import { describe, expect, it } from 'vitest';
import { parseAnalysisOutput } from '../../src/intelligence/output-validator.js';

function validOutput(overrides: Record<string, unknown> = {}) {
  return {
    status: 'POTENTIAL_VIOLATION',
    summary: 'The reported conduct may breach the password rule.',
    riskLevel: 'HIGH',
    violations: [
      {
        evidenceId: 'E1',
        explanation: 'Sharing a password is prohibited.',
      },
    ],
    recommendedActions: [{ action: 'Reset the password.', reason: 'It may be compromised.' }],
    missingInformation: ['When the password was shared.'],
    limitations: [],
    ...overrides,
  };
}

function parse(value: unknown) {
  return parseAnalysisOutput(typeof value === 'string' ? value : JSON.stringify(value));
}

describe('parseAnalysisOutput', () => {
  it('accepts a well-formed response', () => {
    const result = parse(validOutput());
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.output.violations).toEqual([{ evidenceId: 'E1', explanation: 'Sharing a password is prohibited.' }]);
    }
  });

  it('accepts a fenced response, normalises the evidence id and discards model-supplied citation metadata', () => {
    const output = validOutput({
      violations: [
        {
          evidenceId: 'e1',
          explanation: 'Sharing a password is prohibited.',
          policyTitle: 'Invented Policy',
          policyVersion: 99,
          clauseIdentifier: 'XYZ-9',
          evidence: 'Invented quotation',
        },
      ],
    });
    const result = parse(`\`\`\`json\n${JSON.stringify(output)}\n\`\`\``);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.output.violations[0]).toEqual({ evidenceId: 'E1', explanation: 'Sharing a password is prohibited.' });
    }
  });

  it.each([
    ['not JSON', 'The employee violated the policy.'],
    ['a JSON array', '[1,2,3]'],
    ['a JSON string', '"text"'],
    ['truncated JSON', '{"status": "POTENTIAL_VIOLATION", "summary": '],
  ])('rejects %s as INVALID_JSON', (_label, raw) => {
    const result = parse(raw);
    expect(result).toMatchObject({ valid: false, reason: 'INVALID_JSON' });
  });

  it.each([
    ['an unknown status', { status: 'GUILTY' }],
    ['an unknown risk level', { riskLevel: 'SEVERE' }],
    ['a missing summary', { summary: undefined }],
    ['an empty summary', { summary: '   ' }],
    ['an over-long summary', { summary: 'x'.repeat(2001) }],
    ['a malformed evidence id', { violations: [{ ...validOutput().violations[0], evidenceId: 'chunk-123' }] }],
    ['a missing explanation', { violations: [{ evidenceId: 'E1' }] }],
    ['an over-long explanation', { violations: [{ evidenceId: 'E1', explanation: 'q'.repeat(1501) }] }],
    ['too many violations', { violations: Array.from({ length: 11 }, () => validOutput().violations[0]) }],
    ['too many limitations', { limitations: Array.from({ length: 11 }, (_, index) => `limit ${index}`) }],
    ['a non-array recommendation list', { recommendedActions: 'call HR' }],
    ['POTENTIAL_VIOLATION without violations', { violations: [] }],
    ['violations under a non-violation status', { status: 'NO_POLICY_VIOLATION_IDENTIFIED' }],
    ['INSUFFICIENT_INFORMATION with a risk level', { status: 'INSUFFICIENT_INFORMATION', violations: [], riskLevel: 'LOW' }],
  ])('rejects %s as SCHEMA_MISMATCH', (_label, overrides) => {
    const result = parse(validOutput(overrides));
    expect(result).toMatchObject({ valid: false, reason: 'SCHEMA_MISMATCH' });
  });

  it('reports issue paths without echoing response content', () => {
    const result = parse(validOutput({ riskLevel: 'SECRET-CONTENT-123' }));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.join(' ')).toContain('riskLevel');
      expect(result.issues.join(' ')).not.toContain('SECRET-CONTENT-123');
    }
  });

  it('accepts an insufficient-information response with no violations', () => {
    const result = parse(validOutput({ status: 'INSUFFICIENT_INFORMATION', riskLevel: 'UNDETERMINED', violations: [] }));
    expect(result.valid).toBe(true);
  });

  it('rejects status and risk combinations that contradict each other', () => {
    const cases: Array<[string, string, unknown[], boolean]> = [
      ['NO_POLICY_VIOLATION_IDENTIFIED', 'CRITICAL', [], false],
      ['NO_POLICY_VIOLATION_IDENTIFIED', 'HIGH', [], false],
      ['NO_POLICY_VIOLATION_IDENTIFIED', 'MEDIUM', [], false],
      ['NO_POLICY_VIOLATION_IDENTIFIED', 'LOW', [], true],
      ['NO_POLICY_VIOLATION_IDENTIFIED', 'UNDETERMINED', [], true],
      ['ANALYSIS_COMPLETED', 'HIGH', [], false],
      ['ANALYSIS_COMPLETED', 'LOW', [], true],
      ['INSUFFICIENT_INFORMATION', 'LOW', [], false],
      ['INSUFFICIENT_INFORMATION', 'UNDETERMINED', [], true],
      ['POTENTIAL_VIOLATION', 'HIGH', [], false],
      ['NO_POLICY_VIOLATION_IDENTIFIED', 'LOW', [{ evidenceId: 'E1', explanation: 'x' }], false],
      ['POTENTIAL_VIOLATION', 'UNDETERMINED', [{ evidenceId: 'E1', explanation: 'Severity depends on facts not reported.' }], true],
    ];
    for (const [status, riskLevel, violations, valid] of cases) {
      const result = parse(validOutput({ status, riskLevel, violations }));
      expect({ status, riskLevel, violations: violations.length, valid: result.valid }).toEqual({ status, riskLevel, violations: violations.length, valid });
    }
  });
});
