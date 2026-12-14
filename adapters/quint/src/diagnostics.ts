// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { lookupSrsRefs } from './planGenerator.ts';
import type { CounterexampleDiagnostic, ExecutionErrorDiagnostic, QuintPlan } from './types.ts';

export interface ExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

export type QuintRunClassification = 'passed' | 'violation' | 'error';

/**
 * Determine whether Quint command output represents an actual invariant violation (counterexample)
 * rather than an execution/compilation/configuration error (e.g. QNT500, parse error, timeout).
 */
export function isQuintInvariantViolation(output: string): boolean {
  return /\[violation\]/i.test(output) || /\binvariant\b[^\n]*\bviolated\b/i.test(output);
}

/**
 * Strictly classify a `quint run` execution result into:
 * - `passed`: exit code 0
 * - `violation`: non-zero exit with an explicit invariant violation / counterexample
 * - `error`: any other non-zero exit (compile error, QNT500 uninitialized const, timeout, etc.)
 */
export function classifyQuintRunResult(res: ExecResult): QuintRunClassification {
  if (res.exitCode === null) {
    return 'error';
  }
  if (res.ok) {
    return 'passed';
  }
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  return isQuintInvariantViolation(combined) ? 'violation' : 'error';
}

/** Return a single-line summary of a Quint execution error for evidence notes. */
export function summarizeExecutionError(output: string): string {
  const firstNonEmpty = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstNonEmpty) {
    return 'Quint command failed without output';
  }
  return firstNonEmpty.length > 200 ? `${firstNonEmpty.slice(0, 197)}...` : firstNonEmpty;
}

/** Build a counterexample diagnostic with reverse-looked-up SRS IDs. */
export function buildCounterexampleDiagnostic(
  plan: QuintPlan,
  modelId: string,
  file: string,
  definition: string,
  output: string,
): CounterexampleDiagnostic {
  const srsRefs = lookupSrsRefs(plan, definition, modelId);
  const refLabel = srsRefs.length > 0 ? srsRefs.join(', ') : '(unmapped)';
  return {
    modelId,
    file,
    definition,
    srsRefs,
    message: `Counterexample for "${definition}" in "${file}" (SRS: ${refLabel})`,
    output,
  };
}

/** Build an execution error diagnostic with reverse-looked-up SRS IDs. */
export function buildExecutionErrorDiagnostic(
  plan: QuintPlan,
  modelId: string,
  file: string,
  definition: string,
  output: string,
): ExecutionErrorDiagnostic {
  const srsRefs = lookupSrsRefs(plan, definition, modelId);
  const refLabel = srsRefs.length > 0 ? srsRefs.join(', ') : '(unmapped)';
  const summary = summarizeExecutionError(output);
  return {
    modelId,
    file,
    definition,
    srsRefs,
    message: `Execution error for "${definition}" in "${file}" (SRS: ${refLabel}): ${summary}`,
    output,
  };
}
