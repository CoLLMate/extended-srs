// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import {
  computeArtifactHashes,
  loadStructuredSuite,
  runStructuredSuite,
  writeVerificationOutcome,
} from '../src/index.ts';
import { browserDriver } from './driver.mjs';
import { assets, serve } from './server.mjs';

const { values } = parseArgs({ options: { headed: { type: 'boolean' }, out: { type: 'string' } } });
const root = import.meta.dirname;
const suite = await loadStructuredSuite({ root, suiteId: 'reservations' });
const parent = resolve(values.out ?? join(root, '.verification', 'playwright'));
mkdirSync(parent, { recursive: true });
const output = mkdtempSync(join(parent, 'stock-ui-'));
process.stdout.write(`SRS root ${root}\nResults ${output}\n`);
const inputs = ['driver.mjs', 'server.mjs', 'run.mjs', 'package-lock.json', ...assets];
const browser = await chromium.launch({
  headless: !values.headed,
  slowMo: values.headed ? 180 : 0,
});
process.stdout.write(`Chromium ${browser.version()}\n`);
async function run(name, calculation, control) {
  const app = await serve(root, calculation);
  const folder = join(output, 'screenshots', name);
  try {
    const { outcome, traces } = await runStructuredSuite({
      suite,
      channel: 'ui',
      control,
      driver: browserDriver(browser, app.url, folder),
      artifactHashes: computeArtifactHashes(root, [...inputs, calculation]),
    });
    const destination = name === 'precondition' ? 'diagnostics' : 'runs';
    writeVerificationOutcome(join(output, destination, name + '.json'), outcome);
    writeFileSync(join(output, 'traces', name + '.json'), JSON.stringify(traces, null, 2) + '\n');
    for (const entry of outcome.outcomes) {
      const kind = entry.control ? 'control' : 'scenario';
      const detail = entry.note ? ` (${entry.note})` : '';
      process.stdout.write(`[${name}] ${kind} ${entry.ref} ${entry.result}${detail}\n`);
    }
    assert.equal(outcome.channel, 'ui');
    for (const trace of traces) {
      for (const step of trace.steps) {
        if (step.kind !== 'fixture' && step.name !== 'operation.result') {
          assert.equal(step.channel, 'ui', step.step);
        }
      }
    }
    return outcome.outcomes;
  } finally {
    await app.close();
  }
}

try {
  mkdirSync(join(output, 'traces'));
  const normal = await run('normal', 'web/available.mjs');
  assert.deepEqual(
    normal.map((o) => [o.ref, o.result, o.control]),
    [
      ['AC-UC001-01', 'passed', false],
      ['AC-UC001-02', 'passed', false],
    ],
  );
  const after = { ref: 'AC-UC001-01', step: 'after' };
  const missing = { ref: 'AC-UC001-02', step: 'missing-stock' };
  for (const [name, control] of [
    ['after', after],
    ['missing', missing],
  ]) {
    const results = await run(name, 'faults/' + name + '.mjs', control);
    assert.deepEqual(
      results.map((o) => [o.ref, o.control, o.result, o.scope.control_step]),
      [[control.ref, true, 'failed', control.step]],
    );
  }
  // The same missing-product defect breaks the first AC's setup.
  // Keep this diagnostic separate from the two successful negative controls.
  const blocked = await run('precondition', 'faults/missing.mjs', after);
  assert.deepEqual(
    blocked.map((o) => o.result),
    ['not_run'],
  );
} finally {
  await browser.close();
}
