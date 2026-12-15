// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export type VerificationResult =
  'proved' | 'passed' | 'failed' | 'inconclusive' | 'error' | 'not_run' | 'not_applicable';

export type VerificationStrength = 'proof' | 'exhaustive' | 'bounded' | 'sampling' | 'check';

export type VerificationExecutionMode = 'rerun' | 'historical' | 'transcribed';

export interface VerificationTool {
  name: string;
  version?: string;
  [key: `x-${string}`]: unknown;
}

export interface VerificationOutcomeEntry {
  ref: string;
  result: VerificationResult;
  strength: VerificationStrength;
  control?: boolean;
  scope?: Record<string, unknown>;
  note?: string;
  [key: `x-${string}`]: unknown;
}

export interface VerificationOutcome {
  schema_version: string;
  lane: string;
  target?: string;
  channel?: string;
  tool: VerificationTool;
  execution_mode: VerificationExecutionMode;
  ran_at: string;
  artifact_hashes: Record<string, string>;
  outcomes: VerificationOutcomeEntry[];
  [key: `x-${string}`]: unknown;
}

export interface ModelCheckProfile {
  name: string;
  description?: string;
  bounds: Record<string, number | string | boolean>;
  [key: `x-${string}`]: unknown;
}

export interface VerificationTarget {
  id: string;
  language: string;
  description?: string;
  e2e_channels?: string[];
  [key: `x-${string}`]: unknown;
}

export interface E2ESuiteReference {
  id: string;
  index: string;
  operations: string;
  ref_prefix?: string;
}

export interface VerificationPolicy {
  required_lanes?: Record<string, string[]>;
  e2e?: { suites: E2ESuiteReference[] };
  model_check?: {
    profiles?: ModelCheckProfile[];
    [key: `x-${string}`]: unknown;
  };
  targets?: VerificationTarget[];
  [key: `x-${string}`]: unknown;
}

export type FormalModelLanguage = 'quint' | 'tlaplus';

export interface FormalModelFile {
  path: string;
  description?: string;
  [key: `x-${string}`]: unknown;
}

export type FormalModelMappingAs = 'invariant' | 'temporal' | 'assumption' | 'structure';

export interface FormalModelMapping {
  ref: string;
  as: FormalModelMappingAs;
  definition?: string;
  file?: string;
  partial?: boolean;
  note?: string;
  [key: `x-${string}`]: unknown;
}

export interface FormalModelOmission {
  ref: string;
  reason: string;
  [key: `x-${string}`]: unknown;
}

export interface FormalModelDefinition {
  id: string;
  name?: string;
  description?: string;
  language: FormalModelLanguage;
  language_version?: string;
  files: FormalModelFile[];
  formalizes?: FormalModelMapping[];
  omits?: FormalModelOmission[];
  [key: `x-${string}`]: unknown;
}

export type PropertyKind =
  | 'invariant'
  | 'safety'
  | 'eventual_consistency'
  | 'assumption'
  | 'constraint'
  | 'acceptance_criteria';

export interface DerivedProperty {
  id: string;
  kind: PropertyKind;
  source: string;
  description: string;
  rule?: string;
  aggregate?: string;
  aggregates?: string[];
  assumptions?: string[];
  req_id?: string;
}

export type VerificationDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface VerificationDiagnostic {
  severity: VerificationDiagnosticSeverity;
  code: string;
  message: string;
  path?: string;
  ref?: string;
  model_id?: string;
  lane?: string;
}

export type FreshnessStatus = 'fresh' | 'missing' | 'mismatch' | 'untracked';

export interface OutcomeFreshness {
  index: number;
  lane: string;
  target?: string;
  channel?: string;
  ran_at: string;
  status: FreshnessStatus;
  stale: boolean;
  missing_paths: string[];
  mismatched_paths: string[];
}

export type FormalCoverageStatus =
  'formalized' | 'partial' | 'omitted' | 'uncovered' | 'contradictory';

export interface FormalModelPropertyCoverage {
  ref: string;
  status: FormalCoverageStatus;
  models: string[];
  omit_reasons: string[];
}

export interface FormalModelAnalysisResult {
  valid: boolean;
  diagnostics: VerificationDiagnostic[];
  coverage: FormalModelPropertyCoverage[];
  files_loaded: string[];
  files_unloaded: string[];
}

export type CellStatus = 'verified' | 'not_applicable' | 'stale' | 'failed' | 'missing';

export type ControlStatus = 'passed' | 'stale' | 'failed';

export interface CoverageCell {
  ref: string;
  kind: PropertyKind;
  lane: string;
  required: boolean;
  status: CellStatus;
  gap: boolean;
  result?: VerificationResult;
  strength?: VerificationStrength;
  stale: boolean;
  ran_at?: string;
  target?: string;
  channel?: string;
  note?: string;
}

export interface CoverageGap {
  ref: string;
  kind: PropertyKind;
  lane: string;
  target?: string;
  channel?: string;
  reason: 'missing' | 'stale' | 'failed';
}

export interface ControlEvaluation {
  ref: string;
  lane: string;
  target?: string;
  channel?: string;
  result: VerificationResult;
  stale: boolean;
  status: ControlStatus;
  ran_at: string;
  note?: string;
}

export interface MissingNegativeControl {
  ref: string;
  lane: string;
  status: CellStatus;
}

export interface VerificationEvaluationSummary {
  total_properties: number;
  total_required_cells: number;
  verified_cells: number;
  not_applicable_cells: number;
  gap_count: number;
  stale_outcomes: number;
  control_total: number;
  control_passed: number;
  control_failed: number;
  control_stale: number;
  missing_negative_control_count: number;
}

export interface VerificationEvaluationResult {
  valid: boolean;
  diagnostics: VerificationDiagnostic[];
  properties: DerivedProperty[];
  freshness: OutcomeFreshness[];
  cells: CoverageCell[];
  gaps: CoverageGap[];
  controls: ControlEvaluation[];
  missing_negative_controls: MissingNegativeControl[];
  summary: VerificationEvaluationSummary;
}

export interface VerificationEvaluationOptions {
  currentHashes?: Record<string, string>;
  policy?: VerificationPolicy;
}

export interface NormalizedAggregateInvariant {
  id: string;
  description: string;
  rule?: string;
  aggregate?: string;
}

export interface NormalizedAggregate {
  id?: string;
  name?: string;
  boundedContext?: string;
  invariants: NormalizedAggregateInvariant[];
  raw: Record<string, unknown>;
}

export interface NormalizedSystemProperty {
  id: string;
  kind: 'safety' | 'eventual_consistency';
  description: string;
  aggregates?: string[];
  assumptions?: string[];
  req_id?: string;
}

export interface NormalizedConstraint {
  id: string;
  category: 'technical' | 'business' | 'regulatory';
  kind: 'assumption' | 'constraint';
  description: string;
}

export interface NormalizedAcceptanceCriterion {
  id: string;
  ucId: string;
  useCaseName: string;
  source: string;
  scenario: string;
  description: string;
  givenSteps: string[];
  whenSteps: string[];
  thenSteps: string[];
  flowPath?: string[];
}

export interface NormalizedUseCase {
  id: string;
  name: string;
  source: 'list' | 'use_cases';
  acceptanceCriteria: NormalizedAcceptanceCriterion[];
  raw: Record<string, unknown>;
}

export interface NormalizedSrsForVerification {
  aggregates: NormalizedAggregate[];
  systemProperties: NormalizedSystemProperty[];
  constraints: NormalizedConstraint[];
  useCases: NormalizedUseCase[];
  acceptanceCriteria: NormalizedAcceptanceCriterion[];
  formalModels: FormalModelDefinition[];
  rawFormalModels: unknown[];
  verificationPolicy?: VerificationPolicy;
  verificationEvidenceDir?: string;
  knownIds: Set<string>;
}

export interface FormalSrsRefAnnotation {
  ref: string;
  summary: string;
  line: number;
}

export interface FormalDefinitionInfo {
  name: string;
  kind: string;
  line: number;
  end_line: number;
  snippet: string;
  srs_refs: FormalSrsRefAnnotation[];
}

export type FormalTraceabilityStatus =
  | 'matched'
  | 'missing_srs_ref'
  | 'srs_ref_mismatch'
  | 'definition_not_found'
  | 'file_unloaded'
  | 'undeclared_in_srs'
  | 'unknown_srs_id';

export interface FormalTraceabilitySrsSide {
  id: string;
  kind?: PropertyKind;
  source?: string;
  description?: string;
  rule?: string;
  aggregate?: string;
  aggregates?: string[];
  assumptions?: string[];
  req_id?: string;
  uc_id?: string;
  scenario?: string;
  given_steps?: string[];
  when_steps?: string[];
  then_steps?: string[];
  as?: FormalModelMappingAs;
  partial: boolean;
  note?: string;
}

export interface FormalTraceabilityFormalSide {
  model_id: string;
  language: FormalModelLanguage;
  file?: string;
  line?: number;
  end_line?: number;
  definition?: string;
  kind?: string;
  srs_refs: FormalSrsRefAnnotation[];
  snippet?: string;
}

export interface FormalTraceabilityReviewHints {
  is_partial: boolean;
  partial_note?: string;
  has_assumptions: boolean;
  assumptions: string[];
  has_negative_control?: boolean;
  negative_control_lanes?: string[];
  checklist: string[];
}

export interface FormalTraceabilityItem {
  status: FormalTraceabilityStatus;
  srs: FormalTraceabilitySrsSide;
  formal: FormalTraceabilityFormalSide;
  review_hints: FormalTraceabilityReviewHints;
}

export interface FormalTraceabilitySummary {
  total: number;
  matched: number;
  missing_srs_ref: number;
  srs_ref_mismatch: number;
  definition_not_found: number;
  file_unloaded: number;
  undeclared_in_srs: number;
  unknown_srs_id: number;
  partial_count: number;
}

export interface FormalTraceabilityResult {
  items: FormalTraceabilityItem[];
  summary: FormalTraceabilitySummary;
  diagnostics: VerificationDiagnostic[];
  files_loaded: string[];
  files_unloaded: string[];
}
