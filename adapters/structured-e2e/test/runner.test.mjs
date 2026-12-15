// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { validateVerificationOutcome } from 'extended-srs-core/verification';
import { loadStructuredSuite, runStructuredSuite, computeArtifactHashes } from '../src/index.ts';
import { inventoryDriver } from '../example-in-process/driver.mjs';

const root = join(import.meta.dirname, '../example-in-process');
const artifactHashes = computeArtifactHashes(root, [join(root, 'driver.mjs')]);
const control = { ref: 'AC-UC001-01', step: 'before' };
async function options() {
  return {
    suite: await loadStructuredSuite({ root, suiteId: 'reservations' }),
    driver: inventoryDriver(),
    channel: 'in-process',
    artifactHashes,
  };
}

test('one valid outcome per AC, including observation-only, with isolated state and complete inputs', async () => {
  const opts = await options();
  const { outcome, traces } = await runStructuredSuite(opts);
  assert.deepEqual(validateVerificationOutcome(outcome), []);
  assert.deepEqual(
    outcome.outcomes.map((o) => [o.ref, o.result]),
    [
      ['AC-UC001-01', 'passed'],
      ['AC-UC001-02', 'passed'],
    ],
  );
  assert.equal(new Set(outcome.outcomes.map((o) => o.scope.run_id)).size, 2);
  assert.deepEqual(
    Object.keys(outcome.artifact_hashes).sort(),
    [
      'srs.md',
      'acceptance.md',
      'driver.mjs',
      'index.json',
      'operations.json',
      'cases.json',
      'empty.json',
    ].sort(),
  );
  assert.deepEqual(
    traces[0].steps.map((s) => s.step),
    ['reset', 'ready', 'create', 'before', 'reserve', 'receipt', 'after'],
  );
  assert.equal(traces[1].steps.length, 1);
});

test('a later match cannot hide an intermediate mismatch or expose driver data', async () => {
  const opts = await options();
  const reader = opts.driver.observations['inventory.get'];
  const read = reader.read;
  reader.read = async (ctx, scope) => {
    assert.deepEqual(Object.keys(scope), ['sku']);
    assert.equal(ctx.scenario, undefined);
    assert.equal(ctx.expected, undefined);
    const result = await read(ctx, scope);
    if (result.value.count === 3) {
      result.value.count = 77;
      result.value.email = 'private@example.com';
    }
    return result;
  };
  const { outcome, traces } = await runStructuredSuite(opts);
  assert.equal(outcome.outcomes[0].result, 'failed');
  assert.equal(traces[0].steps.at(-1).status, 'matched');
  assert.equal(traces[0].steps.find((s) => s.step === 'before').difference, '$.count');
  assert.doesNotMatch(JSON.stringify({ outcome, traces }), /private@example/);
  const detected = await runStructuredSuite({ ...opts, control });
  assert.equal(detected.outcome.outcomes.length, 1);
  assert.equal(detected.outcome.outcomes[0].result, 'failed');
  assert.equal(detected.outcome.outcomes[0].control, true);
  const unrelated = await runStructuredSuite({ ...opts, control: { ...control, step: 'after' } });
  assert.equal(unrelated.outcome.outcomes[0].result, 'inconclusive');
});

test('control must fail at a named scenario observation and never at setup, transport or cleanup', async () => {
  const opts = await options();
  await assert.rejects(
    runStructuredSuite({ ...opts, control: { ...control, step: 'ready' } }),
    /scenario observation/,
  );
  assert.equal(
    (await runStructuredSuite({ ...opts, control })).outcome.outcomes[0].result,
    'passed',
  );
  for (const stage of ['setup', 'ready', 'reserve', 'teardown']) {
    const input = await options();
    let closed = 0;
    const fault = async () => {
      throw new Error('do not log this');
    };
    input.driver.teardown = async () => {
      closed++;
      if (stage === 'teardown') {
        await fault();
      }
    };
    if (stage === 'setup') {
      input.driver.setup = fault;
    }
    if (stage === 'reserve') {
      input.driver.operations['inventory.reserve'] = fault;
    }
    if (stage === 'ready') {
      input.driver.observations['inventory.get'].read = async () => ({ value: { count: 99 } });
    }
    const result = await runStructuredSuite({ ...input, control });
    assert.equal(closed, 1);
    assert.equal(result.outcome.outcomes[0].result, stage === 'ready' ? 'not_run' : 'error');
    if (stage === 'ready') {
      assert.equal(result.traces[0].steps.at(-1).step, 'ready');
    }
    assert.doesNotMatch(JSON.stringify(result), /do not log/);
  }
});

test('a teardown error stops subsequent scenarios', async () => {
  const opts = await options();
  opts.driver.teardown = async () => {
    throw new Error();
  };
  const result = await runStructuredSuite(opts);
  assert.deepEqual(
    result.outcome.outcomes.map((o) => o.result),
    ['error', 'not_run'],
  );
  assert.deepEqual(result.traces[1].steps, []);
});

test('main operations and standalone observations must demonstrate the requested channel', async () => {
  const opts = await options();
  opts.driver.supportedChannels = ['ui'];
  opts.suite.targets[0].e2e_channels = ['ui'];
  opts.channel = 'ui';
  opts.driver.operations['inventory.create'] = async () => ({
    value: { key: 'x' },
    channelVerified: 'api',
  });
  opts.driver.operations['inventory.reserve'] = async () => ({
    value: { reserved: 2 },
    channelVerified: 'ui',
  });
  opts.driver.observations['inventory.get'].read = async () => ({ value: { count: 0 } });
  const result = await runStructuredSuite(opts);
  assert.deepEqual(
    result.outcome.outcomes.map((o) => o.result),
    ['inconclusive', 'inconclusive'],
  );
  assert.equal(
    (await runStructuredSuite({ ...opts, control })).outcome.outcomes[0].result,
    'inconclusive',
  );
});

test('preflight covers later scenarios, fixture operations, modifiers, policy and artifact conflicts before setup', async () => {
  let starts = 0;
  for (const mutate of [
    (o) => {
      o.suite.plans[1].scenario.steps[0].observe = 'absent';
    },
    (o) => {
      delete o.driver.operations['inventory.clear'];
    },
    (o) => {
      o.suite.plans[0].scenario.steps[1].ordering = 'custom';
    },
    (o) => {
      o.suite.plans[0].scenario.steps[1].field_rules = [{ exact: false }];
    },
    (o) => {
      o.suite.plans[1].scenario.steps[0].scope.secret = 'hidden';
    },
    (o) => {
      o.driver.targetId = 'other';
    },
    (o) => {
      o.suite.targets[0].e2e_channels = ['ui'];
    },
    (o) => {
      o.artifactHashes = { 'srs.md': artifactHashes['driver.mjs'] };
    },
  ]) {
    const opts = await options();
    opts.driver.setup = async () => {
      starts++;
    };
    mutate(opts);
    await assert.rejects(runStructuredSuite(opts));
  }
  assert.equal(starts, 0);
});

test('separate selectors and assertions before dispatch, also after resolving a prior operation', async () => {
  const opts = await options();
  opts.suite.plans[0].scenario.steps[1].scope.expected = { count: 3 };
  await assert.rejects(runStructuredSuite(opts), /selector|Assertion/);
  opts.prepareObservation = (step) => {
    const { expected, ...scope } = step.scope;
    return { ...step, scope, expected: expected ?? step.expected };
  };
  const result = await runStructuredSuite(opts);
  assert.equal(result.outcome.outcomes[0].result, 'passed');
  opts.driver.operations['inventory.create'] = async () => ({
    value: { key: { expected: 42 } },
    channelVerified: 'in-process',
  });
  assert.equal((await runStructuredSuite(opts)).outcome.outcomes[0].result, 'error');
});

test('operation.result reads the snapshot, fixture execution uses a separate result map', async () => {
  const opts = await options();
  const plan = opts.suite.plans[0].scenario;
  const shared = { reserved: 2 };
  const apply = opts.driver.operations['inventory.reserve'];
  opts.driver.operations['inventory.reserve'] = async (ctx, args) => {
    await apply(ctx, args);
    return { value: shared, channelVerified: 'in-process' };
  };
  const clear = opts.driver.operations['inventory.clear'];
  opts.driver.operations['inventory.clear'] = async (ctx, args) => {
    shared.reserved++;
    return clear(ctx, args);
  };
  plan.setup = [];
  plan.steps.splice(3, 0, { id: 'empty-again', fixture: 'empty' });
  plan.steps.at(-1).expected = { count: 0 };
  const result = await runStructuredSuite(opts);
  assert.equal(shared.reserved, 3);
  assert.equal(result.outcome.outcomes[0].result, 'passed');
});
