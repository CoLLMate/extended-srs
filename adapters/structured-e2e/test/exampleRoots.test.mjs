// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { computeArtifactHashes, loadStructuredSuite } from '../src/index.ts';

for (const [directory, target, channel] of [
  ['example-in-process', 'stock', 'in-process'],
  ['example-playwright', 'stock-ui', 'ui'],
]) {
  test(directory + ' loads its own SRS and suite before the runner starts', async () => {
    const root = join(import.meta.dirname, '..', directory);
    const suite = await loadStructuredSuite({ root, suiteId: 'reservations' });
    assert.deepEqual(
      suite.targets.map((t) => [t.id, t.e2e_channels]),
      [[target, [channel]]],
    );
    assert.deepEqual(
      suite.plans.map((p) => p.ac.id),
      ['AC-UC001-01', 'AC-UC001-02'],
    );
    assert.deepEqual(
      suite.artifactHashes,
      computeArtifactHashes(root, [
        'srs.md',
        'acceptance.md',
        'index.json',
        'operations.json',
        'cases.json',
        'empty.json',
      ]),
    );
  });
}
