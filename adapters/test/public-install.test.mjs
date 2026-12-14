// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { deriveTraceConfig, generateItfTraces, loadSrsProject } from '../mbt/src/index.ts';
import { runPbtSuite } from '../pbt-mutation/src/index.ts';

const example = fileURLToPath(new URL('../../examples/order-saga/srs.md', import.meta.url));

function cli(adapter, ...args) {
  const entry = fileURLToPath(new URL(`../${adapter}/src/cli.ts`, import.meta.url));
  return execFileSync(process.execPath, [entry, ...args], { encoding: 'utf8' });
}

async function outputDirectory(t) {
  const dir = await mkdtemp(join(tmpdir(), 'extended srs.adapters-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  return dir;
}

test('Quint resolves the public model and its declared definitions', () => {
  const syntax = JSON.parse(cli('quint', 'check-syntax', example));
  assert.equal(syntax.valid, true);
  assert.ok(syntax.definitionsByFile['quint/order_saga.qnt'].some((def) => def.name === 'SAF_001'));
});

test('MBT produces actual traces in an output path containing a dot and a space', async (t) => {
  const project = await loadSrsProject(example);
  const config = await deriveTraceConfig(project, { samples: 1, maxSteps: 2 });
  const result = await generateItfTraces({
    projectRoot: project.projectRoot,
    config,
    tracesDir: await outputDirectory(t),
  });
  assert.ok(result.rows.length > 0);
  for (const row of result.rows) {
    assert.equal(row.traceFiles.length, 1);
    assert.ok(row.totalStates > 0);
  }
});

test('Lean derives obligations for both the specification and the implementation', () => {
  const plan = JSON.parse(cli('lean', 'plan', example));
  assert.ok(plan.spec_targets.length > 0);
  assert.ok(plan.impl_targets.length > 0);
});

test('BDD writes a feature containing an acceptance criterion from the SRS', async (t) => {
  const out = await outputDirectory(t);
  const result = JSON.parse(cli('bdd-e2e', 'generate-features', '--srs', example, '--out', out));
  assert.ok(result.scenarios > 0);
  const contents = await Promise.all(result.written.map((path) => readFile(path, 'utf8')));
  assert.ok(contents.some((feature) => feature.includes('AC-UC001-01')));
});

test('PBT loads and the mutation CLI records a surviving negative control', async (t) => {
  assert.equal(typeof runPbtSuite, 'function');
  const dir = await outputDirectory(t);
  const srs = join(dir, 'srs.md');
  const report = join(dir, 'mutants.json');
  const evidence = join(dir, 'mutation.json');
  await copyFile(example, srs);
  await writeFile(report, JSON.stringify({ killed: 1, survived: 1 }));
  cli(
    'pbt-mutation',
    'mutation',
    '--srs',
    srs,
    '--report',
    report,
    '--refs',
    'SAF-001',
    '--out',
    evidence,
    '--control',
    '--fail-on-survived',
  );
  const outcome = JSON.parse(await readFile(evidence, 'utf8'));
  assert.ok(
    outcome.outcomes.some((row) => row.ref === 'SAF-001' && row.control && row.result === 'failed'),
  );
});
