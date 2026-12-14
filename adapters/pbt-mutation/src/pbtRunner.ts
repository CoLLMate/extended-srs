// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fc from 'fast-check';
import type { VerificationOutcome, VerificationOutcomeEntry } from 'extended-srs-core/verification';
import type { PbtRunSummary, RunPbtSuiteOptions, RunPbtSuiteResult } from './types.ts';

function sanitizeForJson(value: unknown): unknown {
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)),
    );
  } catch {
    return String(value);
  }
}

export async function runPbtSuite(options: RunPbtSuiteOptions): Promise<RunPbtSuiteResult> {
  const ranAt = options.ranAt ?? new Date().toISOString();
  const isControl = Boolean(options.control);
  const summaries: PbtRunSummary[] = [];
  const entries: VerificationOutcomeEntry[] = [];

  for (const spec of options.specs) {
    const params: fc.Parameters<unknown> = {
      numRuns: spec.numRuns ?? options.defaultNumRuns ?? 100,
    };
    if (spec.seed !== undefined) {
      params.seed = spec.seed;
    } else if (options.defaultSeed !== undefined) {
      params.seed = options.defaultSeed;
    }

    const details = await fc.check(spec.property, params);
    const passed = !details.failed;
    const counterexample =
      details.failed && details.counterexample !== null
        ? sanitizeForJson(details.counterexample)
        : undefined;
    let errorMessage: string | undefined;
    if (details.failed) {
      errorMessage =
        details.errorInstance instanceof Error
          ? details.errorInstance.message
          : String(details.errorInstance ?? 'Property failed');
    }

    summaries.push({
      ref: spec.ref,
      passed,
      numRuns: details.numRuns,
      seed: details.seed,
      numShrinks: details.numShrinks,
      ...(counterexample !== undefined ? { counterexample } : {}),
      ...(errorMessage !== undefined ? { errorMessage } : {}),
    });

    const scope: Record<string, unknown> = {
      numRuns: details.numRuns,
      seed: details.seed,
      numShrinks: details.numShrinks,
    };
    if (counterexample !== undefined) {
      scope.counterexample = counterexample;
    }

    const noteParts: string[] = [];
    if (spec.note) {
      noteParts.push(spec.note);
    }
    if (errorMessage) {
      noteParts.push(`counterexample found (${details.numShrinks} shrinks): ${errorMessage}`);
    }

    entries.push({
      ref: spec.ref,
      result: passed ? 'passed' : 'failed',
      strength: 'sampling',
      control: isControl,
      scope,
      ...(noteParts.length > 0 ? { note: noteParts.join('; ') } : {}),
    });
  }

  const outcome: VerificationOutcome = {
    schema_version: '1.0',
    lane: 'pbt',
    ...(options.target ? { target: options.target } : {}),
    tool: {
      name: 'fast-check',
      version: options.toolVersion ?? '4.6.0',
    },
    execution_mode: 'rerun',
    ran_at: ranAt,
    artifact_hashes: { ...options.artifactHashes },
    outcomes: entries,
  };

  return { summaries, outcome };
}
