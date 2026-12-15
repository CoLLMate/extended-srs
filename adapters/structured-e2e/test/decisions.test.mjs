// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { inventoryDriver } from '../example-in-process/driver.mjs';
import { computeArtifactHashes, loadStructuredSuite, runStructuredSuite } from '../src/index.ts';

const root = join(import.meta.dirname, '../example-in-process');
const artifactHashes = computeArtifactHashes(root, [join(root, 'driver.mjs')]);
const control = { ref: 'AC-UC001-01', step: 'before' };

async function example() {
  const suite = await loadStructuredSuite({ root, suiteId: 'reservations' });
  return { suite, driver: inventoryDriver(), channel: 'in-process', artifactHashes };
}

test('a confirmed action and a matching fixture do not replace the main observation', async () => {
  const opts = await example();
  const scenario = opts.suite.plans[0].scenario;
  scenario.steps = scenario.steps.filter((s) => 'operation' in s);
  const { outcome, traces } = await runStructuredSuite(opts);
  assert.ok(traces[0].steps.some((s) => s.phase === 'setup' && s.status === 'matched'));
  assert.ok(traces[0].steps.some((s) => s.phase === 'scenario' && s.channel === opts.channel));
  assert.equal(outcome.outcomes[0].result, 'inconclusive');
});

test('only a single intended failure survives routing and termination checks', async () => {
  const route = 'in-process';
  const suite = (await example()).suite;
  for (const operation of [route, 'api', undefined]) {
    for (const read of [route, 'api', undefined]) {
      for (const other of [false, true]) {
        for (const cleanup of [false, true]) {
          const driver = inventoryDriver();
          const create = driver.operations['inventory.create'];
          driver.operations['inventory.create'] = async (...args) => ({
            ...(await create(...args)),
            channelVerified: operation,
          });
          const observer = driver.observations['inventory.get'];
          const get = observer.read;
          observer.read = async (...args) => {
            const response = await get(...args);
            // The preparation read sees zero. Corrupt the named observation (3),
            // and optionally an unrelated observation (1) after the action.
            if (response.value.count === 0) {
              return response;
            }
            if (response.value.count === 3 || other) {
              response.value.count++;
            }
            return { ...response, channelVerified: read };
          };
          const close = driver.teardown;
          driver.teardown = async (ctx) => {
            await close(ctx);
            if (cleanup) {
              throw new Error('cleanup failed');
            }
          };
          const { outcome, traces } = await runStructuredSuite({
            suite,
            driver,
            channel: route,
            artifactHashes,
            control,
          });
          const mismatches = traces[0].steps
            .filter((s) => s.status === 'mismatch')
            .map((s) => s.step);
          assert.deepEqual(mismatches, other ? ['before', 'after'] : ['before']);
          const detected = operation === route && read !== 'api' && !other;
          const score = detected ? 'failed' : 'inconclusive';
          const expected = cleanup ? 'error' : score;
          assert.equal(outcome.outcomes[0].control, true);
          assert.equal(
            outcome.outcomes[0].result,
            expected,
            JSON.stringify({ operation, read, other, cleanup }),
          );
        }
      }
    }
  }
});

test('a teardown error takes priority over a precondition failure', async () => {
  const opts = await example();
  opts.driver.observations['inventory.get'].read = async () => ({ value: { count: 123 } });
  opts.driver.teardown = async () => {
    throw new Error('cleanup failed');
  };
  const { outcome, traces } = await runStructuredSuite({ ...opts, control });
  assert.equal(outcome.outcomes[0].result, 'error');
  assert.equal(traces[0].teardownFailed, true);
  assert.ok(traces[0].steps.every((s) => s.phase === 'setup'));
});
