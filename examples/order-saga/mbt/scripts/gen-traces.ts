// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Generates the trace set of trace-set.json into traces/ and checks it against
// trace-manifest.json. `--update` rewrites the manifest instead of checking it.
//
// Each row runs the same `quint run` command line that quint-connect 0.1.2 builds for a
// `RunConfig`, so the Rust test, which lets quint-connect run Quint itself, gets the same traces.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MBT_DIR,
  type RowManifest,
  loadManifest,
  loadTraceSet,
  rowDir,
  summarize,
} from '../ts/itf.ts';

const QUINT_VERSION = '0.35.0';
const quint = join(MBT_DIR, 'node_modules', '.bin', 'quint');

const update = process.argv.includes('--update');
const set = loadTraceSet();
const version = execFileSync(quint, ['--version'], { encoding: 'utf8' }).trim();
if (version !== QUINT_VERSION) {
  throw new Error(`quint ${QUINT_VERSION} is required, found ${version}`);
}

const manifest: { [row: string]: RowManifest } =
  update || !existsSync(join(MBT_DIR, 'trace-manifest.json')) ? {} : loadManifest();
const result: { [row: string]: RowManifest } = {};
let failed = false;

for (const row of set.rows) {
  const expected = manifest[row.name];
  const current = existsSync(rowDir(row)) ? summarize(row, set.main) : undefined;
  if (!update && expected && current && current.digest === expected.digest) {
    result[row.name] = current;
    console.log(`${row.name}: up to date (${current.traces} traces, ${current.states} states)`);
    continue;
  }
  rmSync(rowDir(row), { recursive: true, force: true });
  mkdirSync(rowDir(row), { recursive: true });
  const n = String(row.samples);
  execFileSync(
    quint,
    [
      'run',
      set.spec,
      '--seed',
      row.seed,
      '--max-samples',
      n,
      '--n-traces',
      n,
      '--out-itf',
      join(rowDir(row), 'run_{seq}.itf.json'),
      '--mbt',
      '--verbosity',
      '0',
      '--main',
      set.main,
      '--step',
      row.step,
      '--max-steps',
      String(row.maxSteps),
    ],
    { cwd: MBT_DIR, stdio: 'inherit' },
  );
  const generated = summarize(row, set.main);
  result[row.name] = generated;
  console.log(`${row.name}: generated ${generated.traces} traces, ${generated.states} states`);
  if (!update && expected && generated.digest !== expected.digest) {
    console.error(`${row.name}: digest ${generated.digest} differs from the manifest`);
    failed = true;
  }
}

if (update) {
  writeFileSync(join(MBT_DIR, 'trace-manifest.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log('trace-manifest.json updated');
}
if (failed) {
  process.exit(1);
}
