// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from 'node:crypto';
import type { VerificationOutcomeEntry } from 'extended-srs-core/verification';
import type {
  Definition,
  Observation,
  Options,
  Plan,
  RunResult,
  Step,
  StepContext,
  StepRecord,
} from './types.ts';
import { driverArgs, prepare } from './prepare.ts';
import { finish, invalidAfter, remember, verdict } from './decisions.ts';
import { check, difference, resolveValues } from './values.ts';

type Trace = RunResult['traces'][number];

function describeStep(step: Step): Pick<StepRecord, 'kind' | 'name'> {
  if ('fixture' in step) {
    return { kind: 'fixture', name: step.fixture };
  }
  if ('operation' in step) {
    return { kind: 'operation', name: step.operation };
  }
  return { kind: 'observe', name: step.observe };
}

function compare(
  actual: unknown,
  step: Observation,
  prior: Map<string, unknown>,
  options: Options,
) {
  const expected = resolveValues(step.expected, prior);
  const custom = options.comparisons;
  if (custom && Object.hasOwn(custom, step.comparison)) {
    const match = custom[step.comparison](actual, expected, {
      ordering: step.ordering,
      field_rules: step.field_rules,
    });
    check(typeof match === 'boolean', 'Invalid comparison result');
    return match ? undefined : '$';
  }
  return difference(actual, expected);
}

async function execute(
  plan: Plan,
  options: Options,
  compiled: Map<Definition, Step[]>,
  trace: Trace,
  ctx: StepContext,
) {
  const { driver, channel, control, suite } = options;
  const { scenario } = plan;
  let firstMismatch: StepRecord | undefined;
  const hasActions = scenario.steps.some((s) => 'operation' in s && !s.precondition);
  let invalidChannel = false;
  let confirmed = false;
  let observed = false;
  let namedMismatch = false;
  let otherMismatch = false;
  let preconditionFailed = false;
  let crashed = false;
  async function run(def: Definition) {
    for (const id of def.setup ?? []) {
      await run(suite.fixtures.get(id)!);
    }
    const prior = new Map<string, unknown>();
    for (const step of compiled.get(def)!) {
      const setup = def !== scenario || !!step.precondition || 'fixture' in step;
      const record: StepRecord = {
        phase: setup ? 'setup' : 'scenario',
        definition: def.id,
        step: step.id,
        status: 'error',
        ...describeStep(step),
      };
      trace.steps.push(record);
      if ('fixture' in step) {
        await run(suite.fixtures.get(step.fixture)!);
        record.status = 'completed';
        continue;
      }
      let actual: unknown;
      if ('observe' in step && step.observe === 'operation.result') {
        actual = structuredClone(prior.get(String(step.scope.step ?? step.scope.operation)));
      } else {
        const response =
          'operation' in step
            ? await driver.operations[step.operation](
                ctx,
                driverArgs(resolveValues(step.input, prior)),
              )
            : await driver.observations[step.observe].read(
                ctx,
                driverArgs(
                  resolveValues(step.scope, prior),
                  driver.observations[step.observe].selectors,
                ),
              );
        actual = structuredClone(response.value);
        const via = response.channelVerified;
        if (via !== undefined) {
          check(['api', 'ui', 'in-process'].includes(via), 'Invalid observed channel');
          record.channel = via;
        }
        // A supplemental storage read need not exercise the action channel.
        const required = 'operation' in step || !hasActions;
        confirmed = remember(confirmed, setup, via === channel);
        invalidChannel = invalidAfter(
          invalidChannel,
          setup,
          required,
          via !== undefined,
          via === channel,
        );
      }
      if ('operation' in step) {
        prior.set(step.id, actual);
        record.status = 'completed';
      } else {
        check(actual !== undefined, 'Missing observation');
        const diff = compare(actual, step, prior, options);
        const selected = step.id === control?.step;
        observed = remember(observed, setup, true);
        namedMismatch = remember(namedMismatch, setup, !!diff && selected);
        otherMismatch = remember(otherMismatch, setup, !!diff && !selected);
        if (diff) {
          record.status = 'mismatch';
          record.difference = diff;
          if (setup) {
            preconditionFailed = true;
            throw new Error('Precondition mismatch');
          }
          firstMismatch ??= record;
        } else {
          record.status = 'matched';
        }
      }
    }
  }
  try {
    await driver.setup(ctx);
    await run(scenario);
    if (!observed) {
      trace.reason = 'No scenario observation';
    } else if (!confirmed || invalidChannel) {
      trace.reason = 'Channel unverified or inconsistent';
    } else if (control && otherMismatch) {
      trace.reason = 'Unexpected control mismatch';
    } else if (firstMismatch) {
      trace.reason = 'Mismatch at ' + firstMismatch.step + ' ' + firstMismatch.difference;
    }
  } catch {
    // Raw driver errors can contain credentials or personal data.
    crashed = true;
    trace.reason = preconditionFailed ? 'Precondition mismatch' : 'Setup, step or comparison error';
  } finally {
    try {
      await driver.teardown(ctx);
    } catch {
      trace.teardownFailed = true;
      trace.reason = 'Teardown failed';
    }
  }
  const score = verdict(
    confirmed,
    invalidChannel,
    observed,
    !!control,
    namedMismatch,
    otherMismatch,
  );
  return { preconditionFailed, crashed, score };
}

export async function runStructuredSuite(options: Options): Promise<RunResult> {
  const { plans, compiled } = prepare(options);
  const { suite, driver, channel, control } = options;
  const traces: Trace[] = [];
  const outcomes: VerificationOutcomeEntry[] = [];
  const hashes = { ...suite.artifactHashes, ...options.artifactHashes };
  let stopped = false;
  for (const plan of plans) {
    const { ac, scenario } = plan;
    const runId = randomUUID();
    const ctx = Object.freeze({
      runId,
      namespace: 'e2e-' + runId,
      target: driver.targetId,
      ref: ac.id,
      channel,
      actor: scenario.actor,
      businessDate: scenario.business_date,
    });
    const trace: Trace = { ref: ac.id, scenario: scenario.id, steps: [], teardownFailed: false };
    traces.push(trace);
    if (stopped) {
      trace.reason = 'Previous teardown failed';
    }
    const run = stopped ? undefined : await execute(plan, options, compiled, trace, ctx);
    const result = finish(
      stopped,
      trace.teardownFailed,
      !!run?.preconditionFailed,
      !!run?.crashed,
      run?.score ?? 'inconclusive',
    );
    check(
      result === 'passed' ||
        result === 'failed' ||
        result === 'inconclusive' ||
        result === 'error' ||
        result === 'not_run',
      'Unknown E2E verdict',
    );
    stopped ||= trace.teardownFailed;
    outcomes.push({
      ref: ac.id,
      result,
      strength: 'check',
      control: !!control,
      scope: {
        run_id: runId,
        suite: suite.id,
        scenario: scenario.id,
        ...(control ? { control_step: control.step } : {}),
      },
      ...(trace.reason ? { note: trace.reason } : {}),
    });
  }
  return {
    traces,
    outcome: {
      schema_version: '1.0',
      lane: 'e2e',
      target: driver.targetId,
      channel,
      tool: { name: 'extended-srs-structured-e2e-adapter', version: '1.0.0' },
      execution_mode: 'rerun',
      ran_at: new Date().toISOString(),
      artifact_hashes: hashes,
      outcomes,
    },
  };
}
