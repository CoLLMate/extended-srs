// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type {
  FormalModelDefinition,
  FormalModelMappingAs,
  ModelCheckProfile,
  VerificationOutcome,
  VerificationPolicy,
} from 'extended-srs-core/verification';

export interface LoadedSrsProject {
  projectRoot: string;
  srs: Record<string, unknown>;
  srsFiles: string[];
  formalModels: FormalModelDefinition[];
  policy?: VerificationPolicy;
  evidenceDir: string;
}

export type QuintDefinitionKind =
  'val' | 'def' | 'action' | 'temporal' | 'run' | 'var' | 'const' | 'type' | 'assume' | 'module';

export interface QuintDefinitionInfo {
  name: string;
  kind: QuintDefinitionKind;
  file: string;
  line: number;
}

export interface SyntaxCheckDiagnostic {
  severity: 'error' | 'warning';
  code:
    | 'QUINT_FILE_MISSING'
    | 'QUINT_DEFINITION_MISSING'
    | 'QUINT_KIND_MISMATCH'
    | 'QUINT_MAPPING_NO_DEFINITION';
  modelId: string;
  ref: string;
  expectedAs: FormalModelMappingAs;
  definition?: string;
  actualKind?: QuintDefinitionKind;
  file?: string;
  message: string;
}

export interface SyntaxCheckResult {
  valid: boolean;
  diagnostics: SyntaxCheckDiagnostic[];
  definitionsByFile: Record<string, QuintDefinitionInfo[]>;
}

export interface PlannedProperty {
  ref: string;
  as: FormalModelMappingAs;
  definition: string;
  file: string;
  partial?: boolean;
  note?: string;
}

export interface PlannedModel {
  id: string;
  name?: string;
  main?: string;
  profile?: string;
  files: string[];
  invariants: PlannedProperty[];
  temporals: PlannedProperty[];
  assumptions: PlannedProperty[];
  structures: PlannedProperty[];
}

export interface QuintPlan {
  schema_version: '1.0';
  evidence_dir: string;
  profiles: ModelCheckProfile[];
  models: PlannedModel[];
  reverse_map: Record<string, string[]>;
}

export interface NegativeControlSpec {
  ref: string;
  file: string;
  artifactPaths?: string[];
  invariant: string;
  main?: string;
  init?: string;
  step?: string;
  maxSamples?: number;
  maxSteps?: number;
  seed?: string;
  description?: string;
}

export interface QuintRunOptions {
  /** Override main module per file (relative path -> module name). */
  mainModules?: Record<string, string>;
  /** Override init action per file. */
  initActions?: Record<string, string>;
  /** Override step action per file. */
  stepActions?: Record<string, string>;
  /** Number of simulation samples for `quint run` (default: 200). */
  maxSamples?: number;
  /** Max steps per sample for `quint run` (default: 20). */
  maxSteps?: number;
  /** Deterministic seed for `quint run` (default: '0x1'). */
  seed?: string;
  /** Whether to run `quint test` on files with `run` tests (default: true). */
  runTests?: boolean;
  /** Negative control specs to execute and record with `control: true`. */
  negativeControls?: NegativeControlSpec[];
  /** Optional custom command timeout in ms (default: 60000). */
  timeoutMs?: number;
  /** Optional evidence file name inside evidenceDir (default: 'model-check-quint.json'). */
  evidenceFileName?: string;
  /** Whether to write quint-plan.json and .cfg files alongside evidence (default: false). */
  writePlanArtifacts?: boolean;
}

export interface CounterexampleDiagnostic {
  modelId: string;
  file: string;
  definition: string;
  srsRefs: string[];
  message: string;
  output: string;
}

export interface ExecutionErrorDiagnostic {
  modelId: string;
  file: string;
  definition: string;
  srsRefs: string[];
  message: string;
  output: string;
}

export interface AdapterRunResult {
  plan: QuintPlan;
  tlaCfgs: Record<string, string>;
  syntaxCheck: SyntaxCheckResult;
  outcome: VerificationOutcome;
  evidencePath: string;
  counterexamples: CounterexampleDiagnostic[];
  executionErrors: ExecutionErrorDiagnostic[];
  typecheckPassed: boolean;
  testsPassed: boolean;
}
