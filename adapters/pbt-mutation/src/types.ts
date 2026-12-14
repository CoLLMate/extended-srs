// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type * as fc from 'fast-check';
import type { DerivedProperty, VerificationOutcome } from 'extended-srs-core/verification';

export interface SrsVerificationContext {
  srs: Record<string, unknown>;
  properties: DerivedProperty[];
  verificationEvidenceDir: string;
  mutationThreshold: number;
  targets: string[];
}

export interface PbtPropertySpec {
  ref: string;
  property: fc.IProperty<unknown> | fc.IAsyncProperty<unknown>;
  numRuns?: number;
  seed?: number;
  note?: string;
}

export interface RunPbtSuiteOptions {
  specs: readonly PbtPropertySpec[];
  target?: string;
  artifactHashes: Record<string, string>;
  control?: boolean;
  toolVersion?: string;
  ranAt?: string;
  defaultNumRuns?: number;
  defaultSeed?: number;
}

export interface PbtRunSummary {
  ref: string;
  passed: boolean;
  numRuns: number;
  seed: number;
  numShrinks: number;
  counterexample?: unknown;
  errorMessage?: string;
}

export interface RunPbtSuiteResult {
  summaries: PbtRunSummary[];
  outcome: VerificationOutcome;
}

export interface MutationCounts {
  killed: number;
  survived: number;
  timeout: number;
  noCoverage: number;
  compileError: number;
  runtimeError: number;
  ignored: number;
  totalMutants: number;
  detected: number;
  mutationScore: number;
}

export interface StrykerMutantRecord {
  id?: string;
  mutatorName?: string;
  status: string;
}

export interface StrykerFileReport {
  mutants: StrykerMutantRecord[];
}

export interface StrykerJsonReport {
  schemaVersion?: string;
  thresholds?: {
    high?: number;
    low?: number;
    break?: number | null;
  };
  files: Record<string, StrykerFileReport>;
}

export interface GenericMutationSummaryReport {
  killed: number;
  survived: number;
  timeout?: number;
  noCoverage?: number;
  compileError?: number;
  runtimeError?: number;
  ignored?: number;
  mutationScore?: number;
}

export type MutationReportInput = StrykerJsonReport | GenericMutationSummaryReport;

export interface EvaluateMutationOptions {
  report: MutationReportInput;
  refs: readonly string[];
  threshold: number;
  target?: string;
  artifactHashes: Record<string, string>;
  control?: boolean;
  failOnSurvived?: boolean;
  toolName?: string;
  toolVersion?: string;
  ranAt?: string;
  note?: string;
}

export interface MutationEvaluationResult {
  counts: MutationCounts;
  passed: boolean;
  threshold: number;
  outcome: VerificationOutcome;
}
