#!/usr/bin/env node
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { evaluateMutationReport } from './mutationEvaluator.ts';
import {
  computeArtifactHashes,
  loadSrsVerificationContext,
  writeVerificationOutcome,
} from './srsLoader.ts';
import type { MutationReportInput } from './types.ts';

function getFlag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1 || index + 1 >= args.length) {
    return undefined;
  }
  return args[index + 1];
}

function getMultiFlag(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name && i + 1 < args.length) {
      values.push(args[i + 1]);
      i += 1;
    }
  }
  return values;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function main(): void {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'mutation') {
    const srsArg = getFlag(args, '--srs');
    const reportArg = getFlag(args, '--report');
    if (!srsArg || !reportArg) {
      console.error(
        'Usage: mutation --srs <srs.md> --report <mutation-report.json> [--out <outcome.json>] [--target <id>] [--threshold <n>] [--refs <ref1,ref2>] [--control] [--fail-on-survived] [--hash <file>]',
      );
      process.exitCode = 1;
      return;
    }

    const srsPath = resolve(srsArg);
    const projectRoot = dirname(srsPath);
    const reportPath = resolve(reportArg);
    const context = loadSrsVerificationContext(srsPath);
    const report = JSON.parse(readFileSync(reportPath, 'utf8')) as MutationReportInput;

    const target = getFlag(args, '--target') ?? context.targets[0];
    const thresholdArg = getFlag(args, '--threshold');
    const threshold = thresholdArg !== undefined ? Number(thresholdArg) : context.mutationThreshold;
    const refsArg = getFlag(args, '--refs');
    const refs = refsArg
      ? refsArg
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : context.properties.map((p) => p.id);

    const extraHashes = getMultiFlag(args, '--hash');
    const artifactHashes = computeArtifactHashes(projectRoot, [
      srsPath,
      reportPath,
      ...extraHashes.map((h) => resolve(h)),
    ]);

    const evaluation = evaluateMutationReport({
      report,
      refs,
      threshold,
      target,
      artifactHashes,
      control: hasFlag(args, '--control'),
      failOnSurvived: hasFlag(args, '--fail-on-survived'),
    });

    const outArg = getFlag(args, '--out');
    const defaultFileName = target ? `mutation-${target}.json` : 'mutation.json';
    const outPath = outArg
      ? resolve(outArg)
      : join(projectRoot, context.verificationEvidenceDir, defaultFileName);

    writeVerificationOutcome(outPath, evaluation.outcome);
    console.log(
      `Wrote mutation VerificationOutcome (${evaluation.passed ? 'passed' : 'failed'}, score=${evaluation.counts.mutationScore}%) to ${outPath}`,
    );
    return;
  }

  console.error('Unknown command. Supported commands: mutation');
  process.exitCode = 1;
}

main();
