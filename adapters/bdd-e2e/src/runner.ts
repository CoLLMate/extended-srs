// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { VerificationOutcome, VerificationOutcomeEntry } from 'extended-srs-core/verification';
import type {
  AcceptanceScenario,
  E2EAdapterContract,
  E2EChannel,
  EquivalenceComparisonResult,
  ObservedState,
  ScenarioAssertion,
  ScenarioIsolationContext,
} from './types.ts';

export interface RunE2ESuiteOptions {
  adapter: E2EAdapterContract;
  channel: E2EChannel;
  scenarios: readonly AcceptanceScenario[];
  assertScenario: ScenarioAssertion;
  artifactHashes: Record<string, string>;
  control?: boolean;
  businessDate?: string;
  authPrincipal?: string;
  externalStubs?: Record<string, unknown>;
  toolName?: string;
  toolVersion?: string;
}

export interface RunE2ESuiteResult {
  outcome: VerificationOutcome;
  observations: Map<string, ObservedState>;
}

function createIsolationContext(
  scenarioId: string,
  targetId: string,
  channel: E2EChannel,
  options: Pick<RunE2ESuiteOptions, 'businessDate' | 'authPrincipal' | 'externalStubs'>,
): ScenarioIsolationContext {
  return {
    scenarioId,
    namespace: `${targetId}-${channel}-${scenarioId}`.replace(/[^a-zA-Z0-9_-]/g, '_'),
    authPrincipal: options.authPrincipal ?? `test-user-${scenarioId}`,
    businessDate: options.businessDate ?? '2026-12-11',
    externalStubs: { ...options.externalStubs },
  };
}

/**
 * Execute acceptance scenarios through the specified E2E channel and produce a
 * VerificationOutcome document. Enforces channel integrity: an adapter returning
 * observations from a different channel (e.g. api instead of ui) fails the check.
 */
export async function runE2ESuite(options: RunE2ESuiteOptions): Promise<RunE2ESuiteResult> {
  const { adapter, channel, scenarios, assertScenario, artifactHashes } = options;
  const entries: VerificationOutcomeEntry[] = [];
  const observations = new Map<string, ObservedState>();

  for (const scenario of scenarios) {
    const ctx = createIsolationContext(scenario.id, adapter.targetId, channel, options);
    try {
      await adapter.setupScenario(ctx, scenario);
      await adapter.executeAction(ctx, channel, scenario);
      const observed = await adapter.observeResult(ctx, channel, scenario);
      observations.set(scenario.id, observed);

      if (observed.channelVerified !== channel) {
        entries.push({
          ref: scenario.id,
          result: 'failed',
          strength: 'check',
          control: options.control ?? false,
          note: `Channel mismatch: requested "${channel}" but observed "${observed.channelVerified}"`,
        });
      } else {
        const verdict = assertScenario(observed, scenario);
        entries.push({
          ref: scenario.id,
          result: verdict.passed ? 'passed' : 'failed',
          strength: 'check',
          control: options.control ?? false,
          ...(verdict.note ? { note: verdict.note } : {}),
        });
      }
    } catch (error) {
      // A fresh 'failed' control counts as a detected defect. An exception proves no such defect.
      entries.push({
        ref: scenario.id,
        result: 'error',
        strength: 'check',
        control: options.control ?? false,
        note: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await adapter.teardownScenario(ctx);
    }
  }

  const outcome: VerificationOutcome = {
    schema_version: '1.0',
    lane: 'e2e',
    target: adapter.targetId,
    channel,
    tool: {
      name: options.toolName ?? 'extended-srs-bdd-e2e-adapter',
      version: options.toolVersion ?? '1.0.0',
    },
    execution_mode: 'rerun',
    ran_at: new Date().toISOString(),
    artifact_hashes: { ...artifactHashes },
    outcomes: entries,
  };

  return { outcome, observations };
}

/**
 * Compare statusCode and persistedRecord for each scenario. Both targets must
 * have exercised the requested channel, even if their observations agree.
 */
export function compareTargetsEquivalence(
  leftTarget: string,
  leftObs: ReadonlyMap<string, ObservedState>,
  rightTarget: string,
  rightObs: ReadonlyMap<string, ObservedState>,
  channel: E2EChannel,
  scenarios: readonly AcceptanceScenario[],
): EquivalenceComparisonResult[] {
  const results: EquivalenceComparisonResult[] = [];
  for (const scenario of scenarios) {
    const left = leftObs.get(scenario.id);
    const right = rightObs.get(scenario.id);
    const differences: string[] = [];

    for (const [target, observed] of [
      [leftTarget, left],
      [rightTarget, right],
    ] as const) {
      if (!observed) {
        differences.push(`Missing observation for ${target}`);
      } else if (observed.channelVerified !== channel) {
        differences.push(
          `channelVerified mismatch for ${target}: requested "${channel}" but observed "${observed.channelVerified}"`,
        );
      }
    }
    if (left && right) {
      if (left.statusCode !== right.statusCode) {
        differences.push(
          `statusCode differs: ${String(left.statusCode)} vs ${String(right.statusCode)}`,
        );
      }
      if (JSON.stringify(left.persistedRecord) !== JSON.stringify(right.persistedRecord)) {
        differences.push(
          `persistedRecord differs: ${JSON.stringify(left.persistedRecord)} vs ${JSON.stringify(right.persistedRecord)}`,
        );
      }
    }

    results.push({
      scenarioId: scenario.id,
      channel,
      leftTarget,
      rightTarget,
      equivalent: differences.length === 0,
      differences,
    });
  }
  return results;
}

export function writeVerificationOutcome(filePath: string, outcome: VerificationOutcome): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(outcome, null, 2)}\n`, 'utf8');
}
