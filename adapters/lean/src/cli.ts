// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  verifyAeneasProofOutput,
  verifyLeanfranProofOutput,
  verifyVeilProofOutput,
} from './outputParser.ts';
import { generateLeanPlan } from './planGenerator.ts';
import { runLeanAdapter } from './runner.ts';
import { generateScaffoldFiles, writeScaffoldFiles } from './scaffoldGenerator.ts';
import { loadSrsProject } from './srsLoader.ts';

function printUsage(): void {
  process.stderr.write(
    [
      'Usage:',
      '  node src/cli.ts plan <project-or-srs-path>',
      '  node src/cli.ts scaffold <project-or-srs-path> [--overwrite]',
      '  node src/cli.ts verify-output <veil|leanfran|aeneas> <output-file> [--proof <lean-file>] [--expect <a,b>]',
      '  node src/cli.ts run <project-or-srs-path> [--lane <lean-spec|lean-impl|all>]',
      '',
    ].join('\n'),
  );
}

async function handlePlan(rest: string[]): Promise<void> {
  const targetPath = rest[0];
  if (!targetPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }
  const project = await loadSrsProject(targetPath);
  const plan = generateLeanPlan(project);
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
}

async function handleScaffold(rest: string[]): Promise<void> {
  const targetPath = rest[0];
  if (!targetPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }
  const overwrite = rest.includes('--overwrite');
  const project = await loadSrsProject(targetPath);
  const plan = generateLeanPlan(project);
  const result = await writeScaffoldFiles(project.projectRoot, generateScaffoldFiles(plan), {
    overwrite,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

async function handleVerifyOutput(rest: string[]): Promise<void> {
  const mode = rest[0];
  const outputFile = rest[1];
  if (!mode || !outputFile) {
    printUsage();
    process.exitCode = 1;
    return;
  }
  const proofIdx = rest.indexOf('--proof');
  const expectIdx = rest.indexOf('--expect');
  const proofSource =
    proofIdx !== -1 && rest[proofIdx + 1]
      ? await fs.readFile(rest[proofIdx + 1], 'utf8')
      : undefined;
  const expected =
    expectIdx !== -1 && rest[expectIdx + 1] ? rest[expectIdx + 1].split(',').filter(Boolean) : [];
  const output = await fs.readFile(outputFile, 'utf8');

  let check;
  if (mode === 'veil') {
    check = verifyVeilProofOutput(output, expected, proofSource);
  } else if (mode === 'leanfran') {
    check = verifyLeanfranProofOutput(output, expected, proofSource);
  } else {
    check = verifyAeneasProofOutput(output, 0, proofSource);
  }

  process.stdout.write(`${JSON.stringify(check, null, 2)}\n`);
  if (!check.proved) {
    process.exitCode = 1;
  }
}

async function handleRun(rest: string[]): Promise<void> {
  const targetPath = rest[0];
  if (!targetPath) {
    printUsage();
    process.exitCode = 1;
    return;
  }
  const { values } = parseArgs({
    args: rest.slice(1),
    options: { lane: { type: 'string', default: 'all' } },
  });
  const lane = values.lane;
  if (lane !== 'lean-spec' && lane !== 'lean-impl' && lane !== 'all') {
    throw new Error('Expected --lane lean-spec, lean-impl or all');
  }
  const result = await runLeanAdapter(targetPath, { lane });
  process.stdout.write(
    `${JSON.stringify({ evidencePaths: result.evidencePaths, outcomes: result.outcomes }, null, 2)}\n`,
  );
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'plan') {
    await handlePlan(rest);
  } else if (command === 'scaffold') {
    await handleScaffold(rest);
  } else if (command === 'verify-output') {
    await handleVerifyOutput(rest);
  } else if (command === 'run') {
    await handleRun(rest);
  } else {
    printUsage();
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
