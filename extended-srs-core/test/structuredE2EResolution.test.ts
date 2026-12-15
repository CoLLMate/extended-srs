// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { structuredE2E as e2e } from '../src/verification';

const suite = { id: 'stock', index: 'plan/index.json', operations: 'dict.json', ref_prefix: 'AC-' };
const criteria = [
  { id: 'AC-1', ucId: 'UC-1' },
  { id: 'AC-2', ucId: 'UC-1' },
];
const row = { id: '1', file: 'cases.json', uc: 'UC-1' };
const index = {
  scenarios: [row],
  scenario_files: ['cases.json'],
  scenario_count: 1,
  fixtures: ['new'],
  fixture_files: { new: 'initial.json' },
};
const dictionary = {
  operations: [{ id: 'insert' }, { id: 'load' }],
  observations: [{ id: 'read' }, { id: 'operation.result' }],
};
const insert = { id: 'add.1', operation: 'insert', input: { count: 2 } };
const read = {
  id: 'after',
  observe: 'read',
  scope: { items: [{ $result: 'add.1.key' }] },
  expected: 2,
  comparison: 'exact',
};
const before = { ...read, id: 'before', scope: {}, expected: 0 };
const scenario = { id: '1', uc: 'UC-1', setup: ['new'], steps: [insert, read] };
const fixture = { id: 'new', steps: [before] };
const cases = { scenarios: [scenario] };

function resolve(overrides: Record<string, unknown> = {}, alias?: string) {
  const sources: Record<string, unknown> = {
    'plan/index.json': index,
    'plan/cases.json': cases,
    'dict.json': dictionary,
    'plan/initial.json': fixture,
    ...overrides,
  };
  return e2e.resolveSuite(
    suite,
    criteria,
    async (path) => {
      const data = sources[path];
      return typeof data === 'string' ? data : JSON.stringify(data);
    },
    alias,
  );
}

it('resolves nested index files and both AC reference forms, retaining ordered fixture steps', async () => {
  const other = {
    id: 'read-only',
    steps: [
      { id: 'seed', operation: 'load', input: { fixture_id: 'new' } },
      { id: 'again', fixture: 'new' },
      before,
    ],
  };
  const result = await resolve(
    {
      'plan/index.json': {
        ...index,
        scenarios: [row, { id: other.id, file: row.file, ref: 'AC-2' }],
        scenario_count: 2,
      },
      'plan/cases.json': { scenarios: [scenario, other] },
    },
    'load',
  );
  expect(result.plans.map((p) => p.ac)).toEqual(criteria);
  expect(result.plans[0].scenario).toEqual(scenario);
  expect(result.plans[1].scenario.steps[0]).toEqual({ id: 'seed', fixture: 'new' });
  expect(result.plans[1].file).toBe('plan/cases.json');
  expect(result.fixtureFiles.get('new')).toBe('plan/initial.json');
  expect(result.fixtures.get('new')).toEqual(fixture);
  expect(result.dictionary).toEqual(dictionary);
});

it('rejects conflicting or incomplete plans, cycles, missing definitions and unsafe files', async () => {
  const steps = (...steps: unknown[]) => ({ scenarios: [{ ...scenario, steps }] });
  for (const [file, bad, reason] of [
    ['plan/index.json', '{', /Invalid JSON/],
    ['plan/index.json', {}, /scenarios/],
    ['plan/index.json', { ...index, scenario_count: 2 }, /scenario_count/],
    ['plan/index.json', { ...index, fixtures: ['other'] }, /fixtures/],
    ['plan/index.json', { scenarios: [{ ...row, file: '../steps.json' }] }, /Unsafe/],
    ['plan/index.json', { scenarios: [{ ...row, file: 'steps.yaml' }] }, /Expected JSON/],
    ['plan/index.json', { ...index, scenarios: [{ ...row, uc: 'UC-2' }] }, /inconsistent AC/],
    [
      'plan/index.json',
      { ...index, scenarios: [{ ...row, id: 'missing' }] },
      /Missing, duplicated/,
    ],
    [
      'plan/index.json',
      { scenarios: [row, { id: 'two', file: row.file, ref: 'AC-1' }] },
      /Missing, duplicated/,
    ],
    ['plan/initial.json', { ...fixture, id: 'unknown' }, /Fixture ID/],
    ['plan/initial.json', { ...fixture, setup: ['new'] }, /cycle/],
    ['plan/initial.json', { ...fixture, setup: ['unknown'] }, /Missing fixture/],
    ['plan/cases.json', { scenarios: [scenario, scenario] }, /Duplicate scenario/],
    ['plan/cases.json', { scenarios: [scenario, { ...scenario, id: 'two' }] }, /Unindexed/],
    ['plan/cases.json', steps(before, before), /Duplicate step/],
    ['plan/cases.json', steps({ ...before, precondition: true }), /No assertion/],
    ['plan/cases.json', steps({ ...insert, operation: 'load' }, before), /Missing fixture_id/],
    ['plan/cases.json', steps({ ...insert, operation: 'bad' }), /Unknown operation/],
    ['plan/cases.json', steps({ ...before, observe: 'bad' }), /Unknown observation/],
    ['plan/cases.json', steps(read, insert), /forward/],
    [
      'plan/cases.json',
      JSON.stringify(steps(before)).replace('"expected":0', '"expected":0.10000000000000001'),
      /decimal string/,
    ],
  ] as const) {
    await expect(resolve({ [file]: bad }, 'load')).rejects.toThrow(reason);
  }
});

it('rejects result self-comparisons, ambiguous references and lossy observations', () => {
  const prior = new Set(['add', 'add.1']);
  expect(e2e.parseRef('add.1.key', prior)).toEqual({ id: 'add.1', parts: ['key'] });
  const result = { ...read, observe: 'operation.result', scope: { step: 'add.1' } };
  e2e.checkReferences(result, prior);
  e2e.checkReferences({ id: 'seed', fixture: 'new' }, prior);
  expect(() => e2e.checkReferences({ ...result, expected: { $result: 'add.1' } }, prior)).toThrow(
    /Self comparison/,
  );
  expect(() => e2e.checkReferences({ ...result, scope: { operation: 'next' } }, prior)).toThrow(
    /Unknown operation result/,
  );
  expect(() => e2e.walk({ $result: 'add', x: 1 }, String)).toThrow(/Invalid/);
  expect(e2e.hasAssertion({ a: [{ nested: { expected: false } }] })).toBe(true);
  expect(e2e.hasAssertion({ filter: [null, 1, 'key'] })).toBe(false);
  for (const token of ['1e999', '9007199254740993', '1e-400']) {
    expect(() => JSON.parse(token, e2e.readNumber)).toThrow(/Lossy/);
  }
  expect(JSON.parse('[-1.20, 0, 1e-3]', e2e.readNumber)).toEqual([-1.2, 0, 0.001]);
});
