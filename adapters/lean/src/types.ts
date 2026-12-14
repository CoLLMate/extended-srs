// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type {
  DerivedProperty,
  FormalModelDefinition,
  VerificationOutcome,
  VerificationPolicy,
} from 'extended-srs-core/verification';

export type LeanLane = 'lean-spec' | 'lean-impl';

export type LeanImplBackend = 'leanfran' | 'aeneas';

export interface LoadedSrsProject {
  projectRoot: string;
  srs: Record<string, unknown>;
  srsFiles: string[];
  formalModels: FormalModelDefinition[];
  derivedProperties: DerivedProperty[];
  policy?: VerificationPolicy;
  evidenceDir: string;
}

export interface PlannedSpecInvariant {
  ref: string;
  definition: string;
  file: string;
  partial?: boolean;
  note?: string;
}

export interface LeanSpecTarget {
  modelId: string;
  qntFile: string;
  mainModule: string;
  proofFile: string;
  invariants: PlannedSpecInvariant[];
  command: string[];
}

export interface PlannedImplInvariant {
  ref: string;
  description: string;
  aggregate: string;
}

export interface LeanImplTarget {
  targetId: string;
  language: string;
  backend: LeanImplBackend;
  aggregate: string;
  proofFile: string;
  kernelFile?: string;
  invariants: PlannedImplInvariant[];
  command: string[];
}

export interface LeanPlan {
  schema_version: '1.0';
  evidence_dir: string;
  lean_toolchain: string;
  spec_targets: LeanSpecTarget[];
  impl_targets: LeanImplTarget[];
}

export interface ScaffoldFile {
  path: string;
  content: string;
}

export interface ScaffoldResult {
  files: ScaffoldFile[];
  written: string[];
  skipped: string[];
}

export interface ProofOutputCheckResult {
  proved: boolean;
  provedNames: string[];
  missingNames: string[];
  failedNames: string[];
  hasSorry: boolean;
  hasCustomAxiom: boolean;
  diagnostics: string[];
}

export interface CommandExecutionInput {
  command: string;
  args: string[];
  cwd: string;
  timeoutMs: number;
}

export interface CommandExecutionOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type CommandExecutor = (input: CommandExecutionInput) => Promise<CommandExecutionOutput>;

export interface LeanNegativeControlSpec {
  lane: LeanLane;
  ref: string;
  kind: 'sorry' | 'broken-model' | 'broken-kernel';
  targetFile: string;
  expectedNames?: string[];
  command?: string[];
  description?: string;
}

export interface LeanRunOptions {
  lane?: LeanLane | 'all';
  leanToolchain?: string;
  toolVersion?: string;
  timeoutMs?: number;
  commandExecutor?: CommandExecutor;
  negativeControls?: LeanNegativeControlSpec[];
  extraArtifactPaths?: string[];
  ranAt?: string;
}

export interface LeanAdapterRunResult {
  plan: LeanPlan;
  outcomes: VerificationOutcome[];
  evidencePaths: string[];
  specChecks: Array<{ target: LeanSpecTarget; check: ProofOutputCheckResult }>;
  implChecks: Array<{ target: LeanImplTarget; check: ProofOutputCheckResult }>;
  controlChecks: Array<{ spec: LeanNegativeControlSpec; check: ProofOutputCheckResult }>;
}
