// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export type E2EChannel = 'ui' | 'api' | 'in-process';

export interface AcceptanceScenario {
  id: string;
  ucId: string;
  useCaseName: string;
  scenario: string;
  givenSteps: string[];
  whenSteps: string[];
  thenSteps: string[];
  flowPath?: string[];
}

export interface ScenarioIsolationContext {
  scenarioId: string;
  namespace: string;
  authPrincipal: string;
  businessDate: string;
  externalStubs: Record<string, unknown>;
}

export interface ObservedState {
  channelVerified: E2EChannel;
  statusCode?: number;
  body?: unknown;
  persistedRecord?: unknown;
  uiText?: string;
}

/**
 * Tool-agnostic E2E adapter contract.
 * - Each scenario runs with an isolated context (data namespace, auth principal, business date, external stubs).
 * - executeAction never receives expected values; expectations are checked solely against real observed outputs.
 * - observeResult reads from real storage / real UI / real API responses and reports which channel was exercised.
 */
export interface E2EAdapterContract {
  readonly targetId: string;
  readonly supportedChannels: readonly E2EChannel[];
  setupScenario(ctx: ScenarioIsolationContext, scenario: AcceptanceScenario): Promise<void>;
  executeAction(
    ctx: ScenarioIsolationContext,
    channel: E2EChannel,
    scenario: AcceptanceScenario,
  ): Promise<void>;
  observeResult(
    ctx: ScenarioIsolationContext,
    channel: E2EChannel,
    scenario: AcceptanceScenario,
  ): Promise<ObservedState>;
  teardownScenario(ctx: ScenarioIsolationContext): Promise<void>;
}

export interface AssertionResult {
  passed: boolean;
  note?: string;
}

export type ScenarioAssertion = (
  observed: ObservedState,
  scenario: AcceptanceScenario,
) => AssertionResult;

export interface EquivalenceComparisonResult {
  scenarioId: string;
  channel: E2EChannel;
  leftTarget: string;
  rightTarget: string;
  equivalent: boolean;
  differences: string[];
}

export interface GeneratedFeatureFile {
  ucId: string;
  fileName: string;
  content: string;
  scenarioIds: string[];
}
