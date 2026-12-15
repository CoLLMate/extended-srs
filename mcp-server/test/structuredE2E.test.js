// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createSRSFixture } from './fixture.js';
import { withMCP, document, manifest } from './mcpClient.js';

test('validate_extended_srs checks structured suite files without invoking a driver', async (t) => {
  const suite = { id: 'shop', index: 'cases.json', operations: 'ops.json' };
  const project = (suites) =>
    document({ manifest: manifest([]), 'verification-policy': { e2e: { suites } } });
  const fx = await createSRSFixture({ files: { 'srs.md': project([suite]), 'ops.json': '{}' } });
  t.after(() => fx.cleanup());
  await withMCP(fx, async (call) => {
    const validate = async () => (await call('validate_extended_srs')).result;
    const missing = await validate();
    assert.equal(missing.isComplete, false);
    assert.ok(missing.errors.some((e) => e.field === 'verification-policy.e2e.suites[0].index'));
    await fx.writeFile('cases.json', '{}');
    assert.deepEqual((await validate()).errors, []);
    await fx.writeFile('srs.md', project([suite, suite]));
    assert.ok((await validate()).errors.some((e) => e.message.includes('Duplicate E2E')));
    await symlink('ops.json', join(fx.specRoot, 'link.json'));
    await fx.writeFile('srs.md', project([{ ...suite, operations: 'link.json' }]));
    assert.equal((await validate()).isComplete, false);
  });
});
