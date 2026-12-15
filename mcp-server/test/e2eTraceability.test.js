// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createSRSFixture } from './fixture.js';
import { document, manifest, withMCP } from './mcpClient.js';

const inspect = 'inspect_e2e_traceability';
const suite = { id: 'stock', index: 'plan/index.json', operations: 'ops.json', ref_prefix: 'AC-' };
const first = 'AC-UC001-01';
const second = 'AC-UC001-02';
const cases = [
  {
    id: first,
    scenario: 'Reserve',
    given: ['Stock is empty'],
    when: ['Add three'],
    then: ['Stock is three'],
  },
  {
    id: second,
    scenario: 'Read',
    given: ['Inventory'],
    when: ['Read stock'],
    then: ['Stock is zero'],
  },
];
const acFile = (criteria) =>
  document({
    'use-cases': {
      list: [
        {
          uc_id: 'UC-001',
          name: 'Inventory',
          status: 'tentative',
          priority: 'must',
          actors: ['Clerk'],
          description: 'Read inventory',
          acceptance_criteria: criteria,
        },
      ],
    },
  });
const entry = (suites) =>
  document({
    manifest: manifest(['ac.md']),
    'verification-policy': { e2e: { suites } },
    workflow: {
      config: {
        approval_gates: [
          {
            gate_id: 'content-approval',
            gate_type: 'content',
            required_for: ['tentative_to_approved'],
          },
        ],
      },
    },
  });
const dictionary = { operations: [{ id: 'add' }], observations: [{ id: 'stock' }] };
const index = {
  scenarios: [
    { id: 'UC001-01', file: 'steps.json' },
    { id: 'query', file: 'steps.json', ref: second },
  ],
  fixture_files: { base: 'base.json', empty: 'empty.json' },
};
const observe = (n) => ({
  id: 'read',
  observe: 'stock',
  scope: { sku: 'A' },
  expected: { count: n },
  comparison: 'exact',
});
const scenarios = (n) => ({
  scenarios: [
    {
      id: 'UC001-01',
      setup: ['empty'],
      steps: [
        { id: 'create', operation: 'add', input: { count: 3 } },
        { ...observe(n), scope: { sku: { $result: 'create.key' } } },
      ],
    },
    { id: 'query', steps: [observe(0)] },
  ],
});
const base = (n) => ({ id: 'base', steps: [observe(n)] });
async function project(t) {
  const fx = await createSRSFixture({
    files: {
      'srs.md': entry([suite]),
      'ac.md': acFile(cases),
      'ops.json': JSON.stringify(dictionary),
      'plan/index.json': JSON.stringify(index),
      'plan/steps.json': JSON.stringify(scenarios(3)),
      'plan/base.json': JSON.stringify(base(0)),
      'plan/empty.json': JSON.stringify({
        id: 'empty',
        setup: ['base'],
        steps: [{ id: 'reset', fixture: 'base' }],
      }),
    },
  });
  t.after(() => fx.cleanup());
  return fx;
}

test('E2E inspection pairs split AC text with resolved references and keeps discrepancies visible', async (t) => {
  const fx = await project(t);
  const before = await readdir(fx.specRoot, { recursive: true });
  await withMCP(fx, async (call) => {
    const get = async (args) => {
      const r = await call(inspect, args);
      assert.equal(r.success, true, r.error);
      return r.result;
    };
    const all = await get({});
    assert.deepEqual(all.summary, { total: 2, matched: 2, unmapped: 0 });
    const [item, other] = all.items;
    assert.equal(item.ref, first);
    assert.deepEqual(item.srs.source_files, ['ac.md']);
    assert.deepEqual(item.srs.then, cases[0].then);
    assert.deepEqual(item.srs.given, cases[0].given);
    assert.deepEqual(item.srs.when, cases[0].when);
    assert.deepEqual(item.scenario.steps, scenarios(3).scenarios[0].steps);
    assert.equal(item.mapping.file, 'plan/steps.json');
    assert.deepEqual(
      item.fixtures.map((f) => f.file),
      ['plan/empty.json', 'plan/base.json'],
    );
    assert.equal(other.ref, second);
    assert.equal(other.mapping.row.ref, second);
    assert.deepEqual(other.fixtures, []);
    assert.deepEqual((await get({ suite_id: 'stock', ref: first })).items, [item]);
    assert.deepEqual(await readdir(fx.specRoot, { recursive: true }), before);
    await fx.writeFile('plan/steps.json', JSON.stringify(scenarios(2)));
    const mismatch = await get({ ref: first });
    assert.deepEqual(mismatch.items[0].srs.then, ['Stock is three']);
    assert.deepEqual(mismatch.items[0].scenario.steps[1].expected, { count: 2 });
    assert.equal(mismatch.items[0].status, 'matched');
    assert.equal(mismatch.items[0].result, undefined);
    await fx.writeFile(
      'plan/index.json',
      JSON.stringify({ ...index, scenarios: [index.scenarios[0]] }),
    );
    await fx.writeFile(
      'plan/steps.json',
      JSON.stringify({ scenarios: [scenarios(3).scenarios[0]] }),
    );
    const missing = await get({ ref: second });
    assert.equal(missing.items[0].status, 'unmapped');
    assert.equal(missing.summary.unmapped, 1);
  });
});

test('E2E inspection rejects ambiguity, unsafe paths and incomplete inputs without invoking a driver', async (t) => {
  const fx = await project(t);
  await withMCP(fx, async (call) => {
    async function rejects(args, pattern) {
      const r = await call(inspect, args);
      assert.equal(r.success, false);
      assert.match(r.error, pattern);
    }
    await rejects({ ref: 'absent' }, /Unknown acceptance/);
    await rejects({ suite_id: 'absent' }, /Unknown E2E suite/);
    await rejects({ ref: 42 }, /Invalid E2E filter/);
    await rejects({ file: 'outside.json' }, /Invalid E2E filter/);
    for (const ref of ['AC-UNKNOWN', first]) {
      await fx.writeFile(
        'plan/index.json',
        JSON.stringify({
          ...index,
          scenarios: [index.scenarios[0], { ...index.scenarios[1], ref }],
        }),
      );
      await rejects({}, /Unknown or inconsistent AC|Duplicate AC mapping/);
    }
    await fx.writeFile(
      'plan/index.json',
      JSON.stringify({
        ...index,
        fixture_files: { ...index.fixture_files, base: '../secret.json' },
      }),
    );
    await rejects({}, /Unsafe relative path/);
    await symlink('base.json', join(fx.specRoot, 'plan/link.json'));
    await fx.writeFile(
      'plan/index.json',
      JSON.stringify({ ...index, fixture_files: { ...index.fixture_files, base: 'link.json' } }),
    );
    await rejects({}, /Missing or unsafe E2E/);
    await fx.writeFile('plan/index.json', JSON.stringify(index));
    await fx.writeFile(
      'plan/base.json',
      JSON.stringify({ id: 'base', setup: ['empty'], steps: [observe(0)] }),
    );
    await rejects({}, /Fixture cycle/);
    await fx.writeFile('plan/base.json', '{');
    await rejects({}, /Invalid JSON/);
    await fx.writeFile('srs.md', entry([suite, suite]));
    await rejects({}, /Duplicate E2E|Invalid or incomplete/);
    await fx.writeFile('srs.md', document({ manifest: manifest(['absent.md']) }));
    await rejects({}, /Invalid or incomplete|absent/);
  });
});

test('E2E snapshots bind a UC, including filtered-out scenarios, setup and dictionary, through approval and transition', async (t) => {
  const fx = await project(t);
  const uc = { element_id: 'UC-001' };
  await withMCP(fx, async (call) => {
    const get = async (args = {}) => {
      const r = await call(inspect, args);
      assert.equal(r.success, true, r.error);
      return r.result.e2e_review_hashes[uc.element_id];
    };
    const submit = (hash) =>
      call('submit_for_review', {
        ...uc,
        gate_type: 'content',
        consistency_check_result: { e2e_review_hash: hash },
      });
    const history = async () => (await call('get_review_history', uc)).reviews;
    const change = () =>
      call('set_element_status', { ...uc, new_status: 'approved', reason: 'Content accepted' });
    const hash = await get({ ref: second });
    assert.match(hash, /^sha256:[a-f0-9]{64}$/);
    assert.equal(await get(), hash);
    await fx.writeFile('plan/steps.json', JSON.stringify(scenarios(2)));
    const outdated = await submit(hash);
    assert.equal(outdated.success, false);
    assert.match(outdated.error, /changed since inspection/);
    assert.deepEqual(await history(), []);
    await fx.writeFile('plan/steps.json', JSON.stringify(scenarios(3)));
    const pending = await submit(hash);
    assert.equal(pending.success, true, pending.error);
    assert.equal(pending.e2e_review_hash, hash);
    assert.equal((await history())[0].e2e_review_hash, hash);
    const review = { ...uc, review_id: pending.review_id };
    await fx.writeFile('plan/steps.json', JSON.stringify(scenarios(2)));
    const stale = await call('approve_review', review);
    assert.equal(stale.success, false);
    assert.match(stale.error, /E2E review is stale/);
    assert.equal((await history())[0].action, 'submitted');
    assert.equal((await call('reject_review', { ...review, reason: 'Wrong count' })).success, true);
    await fx.writeFile('plan/steps.json', JSON.stringify(scenarios(3)));
    const next = await call('submit_for_review', { ...uc, gate_type: 'content' });
    assert.equal(next.e2e_review_hash, hash);
    const approved = await call('approve_review', { ...uc, review_id: next.review_id });
    assert.equal(approved.success, true, approved.error);
    for (const [file, modified, original] of [
      ['plan/base.json', JSON.stringify(base(1)), JSON.stringify(base(0))],
      [
        'ops.json',
        JSON.stringify({ ...dictionary, operations: [{ id: 'add' }, { id: 'new-op' }] }),
        JSON.stringify(dictionary),
      ],
      ['ac.md', acFile([{ ...cases[0], then: ['Stock is two'] }, cases[1]]), acFile(cases)],
    ]) {
      await fx.writeFile(file, modified);
      assert.notEqual(await get({ ref: second }), hash);
      const blocked = await change();
      assert.equal(blocked.success, false, file);
      assert.match(blocked.error, /approval|gate|review/i);
      await fx.writeFile(file, original);
    }
    const changed = await change();
    assert.equal(changed.success, true, changed.error);
  });
});

test('inspection reports unmapped ACs with no policy and validates suite declarations before reading files', async (t) => {
  const fx = await project(t);
  await withMCP(fx, async (call) => {
    await fx.writeFile('srs.md', document({ manifest: manifest(['ac.md']) }));
    const unmapped = await call(inspect);
    assert.deepEqual(unmapped.result.summary, { total: 2, matched: 0, unmapped: 2 });
    assert.deepEqual(unmapped.result.e2e_review_hashes, {});
    await fx.writeFile('srs.md', entry([{ ...suite, index: '../outside.json' }]));
    const invalid = await call(inspect);
    assert.equal(invalid.success, false);
    assert.match(invalid.error, /index|path|invalid/i);
  });
});

test('an AC without an ID stays visible in the unfiltered review with its source and position', async (t) => {
  const fx = await project(t);
  const missing = {
    scenario: 'Third condition',
    given: ['Initial'],
    when: ['Read'],
    then: ['No value'],
  };
  await fx.writeFile('ac.md', acFile([...cases, missing]));
  await withMCP(fx, async (call) => {
    const r = await call(inspect);
    assert.equal(r.success, true, r.error);
    assert.deepEqual(r.result.summary, { total: 3, matched: 2, unmapped: 1 });
    assert.deepEqual(r.result.items[2], {
      ref: null,
      status: 'unmapped',
      reason: 'missing_id',
      srs: {
        ...missing,
        uc_id: 'UC-001',
        use_case: 'Inventory',
        criterion_index: 2,
        source_files: ['ac.md'],
      },
    });
    const filtered = await call(inspect, { ref: first });
    assert.deepEqual(filtered.result.summary, { total: 1, matched: 1, unmapped: 0 });
  });
});

test('an operation alias retains raw inputs and binds its possible fixture to the UC', async (t) => {
  const fx = await project(t);
  const data = scenarios(3);
  const row = data.scenarios[0];
  delete row.setup;
  row.steps.unshift({ id: 'prepare', operation: 'load', input: { fixture_id: 'empty' } });
  await fx.writeFile(
    'ops.json',
    JSON.stringify({ ...dictionary, operations: [{ id: 'load' }, { id: 'add' }] }),
  );
  await fx.writeFile('plan/steps.json', JSON.stringify(data));
  await withMCP(fx, async (call) => {
    const result = await call(inspect, { ref: first });
    assert.equal(result.success, true, result.error);
    assert.deepEqual(result.result.items[0].scenario.steps[0], row.steps[0]);
    assert.deepEqual(
      result.result.items[0].fixtures.map((f) => f.file),
      ['plan/empty.json', 'plan/base.json'],
    );
    await fx.writeFile('plan/base.json', JSON.stringify(base(1)));
    const updated = await call(inspect, { ref: first });
    assert.notEqual(
      result.result.e2e_review_hashes['UC-001'],
      updated.result.e2e_review_hashes['UC-001'],
    );
  });
});

test('a filtered view cannot hide changes to a second suite or keep a stale implementation gate open', async (t) => {
  const fx = await project(t);
  const other = { ...suite, id: 'audit', index: 'audit/index.json' };
  const uc = { element_id: 'UC-001' };
  await fx.writeFile('ac.md', acFile(cases).replace('"tentative"', '"approved"'));
  await fx.writeFile(
    'srs.md',
    entry([suite, other]).replace('tentative_to_approved', 'approved_to_in_progress'),
  );
  await fx.writeFile('audit/index.json', JSON.stringify({ scenarios: [index.scenarios[1]] }));
  const audit = (count) =>
    JSON.stringify({ scenarios: [{ id: 'query', steps: [observe(count)] }] });
  await fx.writeFile('audit/steps.json', audit(0));
  await withMCP(fx, async (call) => {
    const visible = async () => {
      const result = await call('get_unblocked_elements', { work_type: 'impl' });
      assert.equal(result.success, true, result.error);
      return result.elements.map((el) => el.element_id);
    };
    assert.deepEqual(await visible(), []);
    const filtered = async () => {
      const r = await call(inspect, { suite_id: 'stock', ref: first });
      assert.equal(r.success, true, r.error);
      assert.equal(r.result.items.length, 1);
      return r.result.e2e_review_hashes[uc.element_id];
    };
    const hash = await filtered();
    const submission = await call('submit_for_review', {
      ...uc,
      gate_type: 'content',
      consistency_check_result: { e2e_review_hash: hash },
    });
    assert.equal(submission.success, true, submission.error);
    const approval = await call('approve_review', { ...uc, review_id: submission.review_id });
    assert.equal(approval.success, true, approval.error);
    assert.deepEqual(await visible(), [uc.element_id]);
    await fx.writeFile('audit/steps.json', audit(9));
    assert.notEqual(await filtered(), hash);
    assert.deepEqual(await visible(), []);
  });
});
