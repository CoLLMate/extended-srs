// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { isDeepStrictEqual } from 'node:util';
import { loadItfTraceFile } from './itfParser.ts';
import type {
  ItfTrace,
  MbtDriver,
  MbtReplaySummary,
  MbtStepMismatch,
  MbtTraceReplayResult,
} from './types.ts';

function defaultCompareStates(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
): string[] {
  const keys = Object.keys(actual);
  const diffKeys: string[] = [];
  for (const key of keys) {
    if (!isDeepStrictEqual(expected[key], actual[key])) {
      diffKeys.push(key);
    }
  }
  return diffKeys;
}

function buildMismatch(
  traceFile: string,
  stepIndex: number,
  expected: Record<string, unknown>,
  actual: Record<string, unknown>,
  diffKeys: string[],
): MbtStepMismatch {
  return {
    traceFile,
    stepIndex,
    expected,
    actual,
    diffKeys,
    message: `State mismatch in ${traceFile} at step ${stepIndex} on keys [${diffKeys.join(', ')}]`,
  };
}

/**
 * Replay a single parsed `ItfTrace` against an `MbtDriver`.
 */
export async function replayItfTrace(
  trace: ItfTrace,
  driver: MbtDriver,
): Promise<MbtTraceReplayResult> {
  if (trace.states.length === 0) {
    return {
      traceFile: trace.sourcePath,
      passed: true,
      stepsExecuted: 0,
    };
  }

  const compare = driver.compareStates?.bind(driver) ?? defaultCompareStates;

  try {
    const initial = trace.states[0].values;
    await driver.init(initial);
    const actualInit = await driver.projectState();
    const initDiffs = compare(initial, actualInit);
    if (initDiffs.length > 0) {
      return {
        traceFile: trace.sourcePath,
        passed: false,
        stepsExecuted: 0,
        mismatch: buildMismatch(trace.sourcePath, 0, initial, actualInit, initDiffs),
      };
    }

    let stepsExecuted = 0;
    for (let i = 1; i < trace.states.length; i += 1) {
      const prev = trace.states[i - 1].values;
      const next = trace.states[i].values;
      await driver.step(prev, next, i);
      stepsExecuted += 1;

      const actual = await driver.projectState();
      const diffKeys = compare(next, actual);
      if (diffKeys.length > 0) {
        return {
          traceFile: trace.sourcePath,
          passed: false,
          stepsExecuted,
          mismatch: buildMismatch(trace.sourcePath, i, next, actual, diffKeys),
        };
      }
    }

    return {
      traceFile: trace.sourcePath,
      passed: true,
      stepsExecuted,
    };
  } catch (err) {
    return {
      traceFile: trace.sourcePath,
      passed: false,
      stepsExecuted: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Replay a list of `.itf.json` trace files against an `MbtDriver` and aggregate results.
 */
export async function replayTraceFiles(
  traceFiles: readonly string[],
  driver: MbtDriver,
): Promise<MbtReplaySummary> {
  const results: MbtTraceReplayResult[] = [];
  let tracesPassed = 0;
  let tracesFailed = 0;
  let totalSteps = 0;

  for (const filePath of traceFiles) {
    const trace = await loadItfTraceFile(filePath);
    const res = await replayItfTrace(trace, driver);
    results.push(res);
    totalSteps += res.stepsExecuted;
    if (res.passed) {
      tracesPassed += 1;
    } else {
      tracesFailed += 1;
    }
  }

  return {
    passed: tracesFailed === 0,
    tracesRun: results.length,
    tracesPassed,
    tracesFailed,
    totalSteps,
    results,
  };
}
