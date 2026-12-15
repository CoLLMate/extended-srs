// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type {
  structuredE2E,
  VerificationPolicy,
  VerificationOutcome,
} from 'extended-srs-core/verification';
import type { AcceptanceScenario, E2EChannel } from '../../bdd-e2e/src/types.ts';

export type Fields = structuredE2E.Fields;
export type Observation = structuredE2E.Observation;
export type Step = structuredE2E.Step;
export type Definition = structuredE2E.Definition;
export type Scenario = structuredE2E.Scenario;
export interface Plan {
  ac: AcceptanceScenario;
  scenario: Scenario;
}
export interface Suite {
  id: string;
  plans: Plan[];
  fixtures: Map<string, Definition>;
  targets: NonNullable<VerificationPolicy['targets']>;
  artifactHashes: Record<string, string>;
}
export interface StepContext {
  runId: string;
  namespace: string;
  ref: string;
  target: string;
  channel: E2EChannel;
  actor?: string;
  businessDate?: string;
}
export interface StepResult {
  value: unknown;
  channelVerified?: E2EChannel;
}
export type Handler = (ctx: Readonly<StepContext>, args: Fields) => Promise<StepResult>;
export interface StepDriver {
  targetId: string;
  supportedChannels: readonly E2EChannel[];
  setup(ctx: Readonly<StepContext>): Promise<void>;
  operations: Record<string, Handler>;
  observations: Record<string, { selectors: readonly string[]; read: Handler }>;
  teardown(ctx: Readonly<StepContext>): Promise<void>;
}
export type Assertion = Pick<
  Observation,
  'scope' | 'expected' | 'comparison' | 'ordering' | 'field_rules'
>;
export interface Options {
  suite: Suite;
  driver: StepDriver;
  channel: E2EChannel;
  /** Additional hashes for the driver, comparison rules and implementation. */
  artifactHashes: Record<string, string>;
  /** Split older observation predicates into selectors and assertions before execution. */
  prepareObservation?: (step: Observation) => Assertion;
  /** Custom synchronous comparisons must return true for a match. */
  comparisons?: Record<
    string,
    (
      actual: unknown,
      expected: unknown,
      rule: Pick<Assertion, 'field_rules' | 'ordering'>,
    ) => boolean
  >;
  /** An intentional defect must be detected at this particular observation. */
  control?: { ref: string; step: string };
}
export interface StepRecord {
  phase: 'setup' | 'scenario';
  definition: string;
  step: string;
  kind: 'operation' | 'observe' | 'fixture';
  name: string;
  channel?: E2EChannel;
  status: 'completed' | 'matched' | 'mismatch' | 'error';
  difference?: string;
}
export interface RunResult {
  outcome: VerificationOutcome;
  traces: {
    ref: string;
    scenario: string;
    steps: StepRecord[];
    reason?: string;
    teardownFailed: boolean;
  }[];
}
