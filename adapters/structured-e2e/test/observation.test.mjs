// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { computeArtifactHashes, loadStructuredSuite, runStructuredSuite } from '../src/index.ts';
import { inventoryDriver } from '../example-in-process/driver.mjs';

test('move the threshold and oracle to a comparator and read only the requested value', async () => {
  const root = join(import.meta.dirname, '../example-in-process');
  const suite = await loadStructuredSuite({ root, suiteId: 'reservations' });
  const driver = inventoryDriver();
  const observation = suite.plans[1].scenario.steps[0];
  observation.scope = { sku: 'first', expected: 1, tolerance: 2 };
  observation.expected = { within: true };
  const fetch = driver.observations['inventory.get'].read;
  const calls = [];
  driver.observations['inventory.get'].read = async (ctx, selectors) => {
    calls.push(Object.keys(selectors));
    return fetch(ctx, selectors);
  };
  const options = {
    suite,
    driver,
    channel: 'in-process',
    artifactHashes: computeArtifactHashes(root, [join(root, 'driver.mjs')]),
    prepareObservation(step) {
      if (step.expected.within !== true) {
        return step;
      }
      const { expected, tolerance, ...scope } = step.scope;
      return { scope, expected, comparison: 'within', field_rules: [{ tolerance }] };
    },
  };
  await assert.rejects(runStructuredSuite(options), /Unsupported comparison/);
  assert.equal(calls.length, 0);
  options.comparisons = {
    within(actual, expected, { field_rules }) {
      return Math.abs(actual.count - expected) < field_rules[0].tolerance;
    },
  };
  const run = async () => (await runStructuredSuite(options)).outcome.outcomes[1].result;
  assert.equal(await run(), 'passed');
  observation.scope.expected = 2;
  assert.equal(await run(), 'failed');
  assert.ok(calls.length > 0);
  for (const keys of calls) {
    assert.deepEqual(keys, ['sku']);
  }
});
