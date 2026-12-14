// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type {
  FormalModelDefinition,
  VerificationOutcome,
  VerificationPolicy,
  VerificationTarget,
} from 'extended-srs-core/verification';

export type DriverLanguage = 'typescript' | 'go' | 'rust';

export interface MbtLoadedSrsProject {
  projectRoot: string;
  srs: Record<string, unknown>;
  srsFiles: string[];
  formalModels: FormalModelDefinition[];
  policy?: VerificationPolicy;
  evidenceDir: string;
}

export interface TraceGenerationRow {
  name: string;
  modelId: string;
  spec: string;
  main: string;
  init: string;
  step: string;
  samples: number;
  maxSteps: number;
  seed: string;
  profile?: string;
  targetIds: string[];
  refs: string[];
}

export interface DerivedTraceConfig {
  schema_version: '1.0';
  evidence_dir: string;
  targets: VerificationTarget[];
  rows: TraceGenerationRow[];
}

export interface ItfState {
  meta?: Record<string, unknown>;
  values: Record<string, unknown>;
}

export interface ItfTrace {
  sourcePath: string;
  vars: string[];
  states: ItfState[];
}

export interface GeneratedTraceRowSummary {
  name: string;
  dir: string;
  traceFiles: string[];
  traceCount: number;
  totalStates: number;
  digest: string;
}

export interface TraceGenerationResult {
  config: DerivedTraceConfig;
  tracesDir: string;
  rows: GeneratedTraceRowSummary[];
  quintVersion: string;
}

export interface MbtStepMismatch {
  traceFile: string;
  stepIndex: number;
  action?: string;
  expected: Record<string, unknown>;
  actual: Record<string, unknown>;
  diffKeys: string[];
  message: string;
}

export interface MbtTraceReplayResult {
  traceFile: string;
  passed: boolean;
  stepsExecuted: number;
  mismatch?: MbtStepMismatch;
  error?: string;
}

export interface MbtReplaySummary {
  passed: boolean;
  tracesRun: number;
  tracesPassed: number;
  tracesFailed: number;
  totalSteps: number;
  results: MbtTraceReplayResult[];
}

/**
 * Common trace replay driver contract implemented by TypeScript drivers
 * and mirrored in generated Go / Rust driver skeletons.
 */
export interface MbtDriver<TAction = unknown> {
  readonly name: string;
  readonly language: DriverLanguage;
  /** Initialize or reset the SUT from the initial ITF state (state index 0). */
  init(initialState: Record<string, unknown>): void | Promise<void>;
  /**
   * Execute one transition against the SUT given the previous and next ITF states
   * (and an optional extracted action payload).
   */
  step(
    prevState: Record<string, unknown>,
    nextState: Record<string, unknown>,
    stepIndex: number,
    action?: TAction,
  ): void | Promise<void>;
  /** Project the SUT's concrete state into the abstract state matching Quint `vars`. */
  projectState(): Record<string, unknown> | Promise<Record<string, unknown>>;
  /** Optional custom equality check; defaults to deep structural equality on projected keys. */
  compareStates?(expected: Record<string, unknown>, actual: Record<string, unknown>): string[];
}

export interface GeneratedDriverFile {
  language: DriverLanguage;
  fileName: string;
  content: string;
  vars: string[];
  actions: string[];
  moduleName: string;
}

export interface MbtNegativeControlRun {
  name: string;
  ref?: string;
  driver: MbtDriver;
  description?: string;
}

export interface MbtAdapterRunOptions {
  /** Override trace generation output directory (relative to projectRoot). Default: 'mbt-traces'. */
  tracesDir?: string;
  /** Override samples per row when deriving trace config. */
  samples?: number;
  /** Override maxSteps per row when deriving trace config. */
  maxSteps?: number;
  /** Override base seed when deriving trace config. */
  seed?: string;
  /** Override main module per spec file (relative POSIX path -> module name). */
  mainModules?: Record<string, string>;
  /** Override init action per spec file. */
  initActions?: Record<string, string>;
  /** Override step action per spec file. */
  stepActions?: Record<string, string>;
  /** Executable TypeScript driver to replay generated traces against. */
  driver: MbtDriver;
  /** Negative control drivers (deliberately broken implementations) that must fail replay. */
  negativeControls?: MbtNegativeControlRun[];
  /** Target ID to record on VerificationOutcome. */
  target?: string;
  /** Evidence file name inside evidenceDir (default: 'mbt-trace-replay.json'). */
  evidenceFileName?: string;
  /** Additional implementation/driver file paths (relative to projectRoot) to hash in artifact_hashes. */
  extraArtifactPaths?: string[];
  /** Optional custom command timeout in ms (default: 60000). */
  timeoutMs?: number;
}

export interface MbtAdapterRunResult {
  config: DerivedTraceConfig;
  generation: TraceGenerationResult;
  replay: MbtReplaySummary;
  negativeControlResults: Array<{
    name: string;
    detectedFailure: boolean;
    summary: MbtReplaySummary;
  }>;
  outcome: VerificationOutcome;
  evidencePath: string;
}
