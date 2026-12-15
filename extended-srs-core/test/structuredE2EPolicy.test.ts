// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { expect, it } from 'vitest';
import {
  normalizeSrsForVerification,
  validateVerificationPolicy,
  evaluateVerification,
} from '../src/verification';

const suite = {
  id: 'checkout',
  index: 'test/index.json',
  operations: 'test/ops.json',
  ref_prefix: 'AC-',
};
const policy = { e2e: { suites: [suite] } };

it('preserves suite references separately from coverage and rejects ambiguous IDs', () => {
  expect(normalizeSrsForVerification({ 'verification-policy': policy }).verificationPolicy).toEqual(
    policy,
  );
  expect(validateVerificationPolicy(policy)).toEqual([]);
  const bad = { e2e: { suites: [suite, { ...suite, index: 'other.json' }] } };
  expect(evaluateVerification({ 'verification-policy': bad }, []).diagnostics).toContainEqual(
    expect.objectContaining({ code: 'POLICY_DUPLICATE_E2E_SUITE' }),
  );
});

it('requires a nonempty list and safe JSON paths', () => {
  for (const e2e of [
    null,
    {},
    { suites: [] },
    { suites: [{ id: 'a' }] },
    { suites: [{ ...suite, extra: 1 }] },
  ]) {
    expect(validateVerificationPolicy({ e2e })[0].code).toBe('POLICY_INVALID_E2E');
  }
  for (const index of [
    '/a.json',
    'a/../b.json',
    './file.json',
    'x//a.json',
    'C:/b.json',
    'x\\test.json',
    'a.yml',
    '.../../x.json',
  ]) {
    expect(validateVerificationPolicy({ e2e: { suites: [{ ...suite, index }] } })).toHaveLength(1);
  }
});
