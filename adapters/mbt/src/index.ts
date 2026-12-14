// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { VerificationOutcomeEntry } from 'extended-srs-core/verification';
import {
  generateDriverSkeleton,
  verifyGeneratedDriverContract,
  writeGeneratedDriver,
} from './driverGenerator.ts';
import { buildMbtVerificationOutcome, writeMbtVerificationOutcome } from './evidenceWriter.ts';
import { decodeItfValue, loadItfTraceFile, parseItfJson } from './itfParser.ts';
import { replayItfTrace, replayTraceFiles } from './replayEngine.ts';
import {
  computeArtifactHashes,
  computeFileSha256,
  loadSrsProject,
  toPosixPath,
} from './srsLoader.ts';
import { deriveTraceConfig, inspectQuintFile } from './traceConfig.ts';
import { generateItfTraces, getQuintVersion, resolveQuintBinary } from './traceGenerator.ts';
import type { MbtAdapterRunOptions, MbtAdapterRunResult } from './types.ts';

export * from './types.ts';
export {
  buildMbtVerificationOutcome,
  computeArtifactHashes,
  computeFileSha256,
  decodeItfValue,
  deriveTraceConfig,
  generateDriverSkeleton,
  generateItfTraces,
  getQuintVersion,
  inspectQuintFile,
  loadItfTraceFile,
  loadSrsProject,
  parseItfJson,
  replayItfTrace,
  replayTraceFiles,
  resolveQuintBinary,
  toPosixPath,
  verifyGeneratedDriverContract,
  writeGeneratedDriver,
  writeMbtVerificationOutcome,
};

/**
 * End-to-end MBT adapter entry point:
 * 1. Load `srs.md` via `extended-srs-core`
 * 2. Derive trace generation config from `formal_models[]` and `verification-policy`
 * 3. Generate ITF traces via `quint run`
 * 4. Replay traces against the provided `driver`
 * 5. Replay traces against any `negativeControls` (must fail replay -> `control: true`)
 * 6. Build and write `VerificationOutcome` JSON (`lane: "mbt"`) to `manifest.verification_evidence_dir`
 */
export async function runMbtAdapter(
  projectOrFilePath: string,
  options: MbtAdapterRunOptions,
): Promise<MbtAdapterRunResult> {
  const project = await loadSrsProject(projectOrFilePath);
  const config = await deriveTraceConfig(project, {
    samples: options.samples,
    maxSteps: options.maxSteps,
    seed: options.seed,
    mainModules: options.mainModules,
    initActions: options.initActions,
    stepActions: options.stepActions,
  });

  const generation = await generateItfTraces({
    projectRoot: project.projectRoot,
    config,
    tracesDir: options.tracesDir,
    timeoutMs: options.timeoutMs,
  });

  const allTraceFiles = generation.rows.flatMap((r) => r.traceFiles);
  const replay = await replayTraceFiles(allTraceFiles, options.driver);

  const allRefs = Array.from(new Set(config.rows.flatMap((r) => r.refs)));
  const outcomeEntries: VerificationOutcomeEntry[] = allRefs.map((ref) => ({
    ref,
    result: replay.passed ? 'passed' : 'failed',
    strength: 'sampling',
    scope: {
      driver: options.driver.name,
      language: options.driver.language,
      traces_run: replay.tracesRun,
      total_steps: replay.totalSteps,
    },
    ...(replay.passed
      ? {}
      : {
          note:
            replay.results.find((r) => !r.passed)?.mismatch?.message ??
            replay.results.find((r) => !r.passed)?.error ??
            'MBT trace replay failed',
        }),
  }));

  const negativeControlResults: MbtAdapterRunResult['negativeControlResults'] = [];
  for (const nc of options.negativeControls ?? []) {
    const ncSummary = await replayTraceFiles(allTraceFiles, nc.driver);
    const detectedFailure = !ncSummary.passed;
    negativeControlResults.push({
      name: nc.name,
      detectedFailure,
      summary: ncSummary,
    });
    outcomeEntries.push({
      ref: nc.ref ?? allRefs[0] ?? nc.name,
      result: detectedFailure ? 'failed' : 'passed',
      strength: 'sampling',
      control: true,
      scope: {
        driver: nc.driver.name,
        language: nc.driver.language,
        traces_run: ncSummary.tracesRun,
        traces_failed: ncSummary.tracesFailed,
      },
      note:
        nc.description ??
        (detectedFailure
          ? `Negative control "${nc.name}" failed replay as expected`
          : `Negative control "${nc.name}" unexpectedly passed replay`),
    });
  }

  const target = options.target ?? config.targets[0]?.id;
  const outcome = await buildMbtVerificationOutcome({
    project,
    config,
    outcomes: outcomeEntries,
    toolVersion: `quint-${generation.quintVersion}`,
    target,
    extraArtifactPaths: options.extraArtifactPaths,
  });

  const evidencePath = await writeMbtVerificationOutcome(
    project.projectRoot,
    project.evidenceDir,
    outcome,
    options.evidenceFileName ?? 'mbt-trace-replay.json',
  );

  return {
    config,
    generation,
    replay,
    negativeControlResults,
    outcome,
    evidencePath,
  };
}
