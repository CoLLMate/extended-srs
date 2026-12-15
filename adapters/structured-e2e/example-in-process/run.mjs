// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { join } from 'node:path';
import { computeArtifactHashes, loadStructuredSuite, runStructuredSuite } from '../src/index.ts';
import { inventoryDriver } from './driver.mjs';

const root = import.meta.dirname;
const suite = await loadStructuredSuite({ root, suiteId: 'reservations' });
const artifactHashes = computeArtifactHashes(root, [
  join(root, 'driver.mjs'),
  import.meta.filename,
]);
const { outcome } = await runStructuredSuite({
  suite,
  driver: inventoryDriver(),
  channel: 'in-process',
  artifactHashes,
});
process.stdout.write(JSON.stringify(outcome, null, 2) + '\n');
if (outcome.outcomes.some((entry) => entry.result !== 'passed')) {
  process.exitCode = 1;
}
