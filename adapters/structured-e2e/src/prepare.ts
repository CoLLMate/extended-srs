// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { Definition, Fields, Observation, Options, Step } from './types.ts';
import { acceptsInput } from './decisions.ts';
import { check, checkReferences, hasAssertion, record } from './values.ts';

// This validation is repeated after resolving $result, before handing data to a driver.
export function driverArgs(value: unknown, selectors?: readonly string[]): Fields {
  check(
    record(value) && !Object.hasOwn(value, '$result'),
    'Expected an object of driver arguments',
  );
  const declared = !selectors || Object.keys(value).every((key) => selectors.includes(key));
  check(
    acceptsInput(declared, hasAssertion(value)),
    declared ? 'Assertion in driver arguments' : 'Undeclared observation selector',
  );
  return value;
}

function prepareRead(step: Observation, options: Options) {
  const rule = options.prepareObservation?.(structuredClone(step)) ?? step;
  check(rule.expected !== undefined && typeof rule.comparison === 'string', 'Invalid assertion');
  if (
    rule.comparison !== 'exact' ||
    rule.ordering !== undefined ||
    rule.field_rules !== undefined
  ) {
    const registry = options.comparisons;
    check(
      registry &&
        Object.hasOwn(registry, rule.comparison) &&
        typeof registry[rule.comparison] === 'function',
      'Unsupported comparison or modifiers: ' + step.id,
    );
  }
  const name = step.observe;
  if (name === 'operation.result') {
    driverArgs(rule.scope, ['step', 'operation', 'fields']);
    check(
      Object.hasOwn(rule.scope, 'step') !== Object.hasOwn(rule.scope, 'operation'),
      'Ambiguous result source',
    );
    const fields = rule.scope.fields;
    if (fields !== undefined) {
      check(
        Array.isArray(fields) &&
          fields.length &&
          record(rule.expected) &&
          fields.every((k) => typeof k === 'string' && Object.hasOwn(rule.expected as Fields, k)) &&
          Object.keys(rule.expected).every((k) => fields.includes(k)),
        'Result fields do not match assertion',
      );
    }
  } else {
    const reads = options.driver.observations;
    check(
      Object.hasOwn(reads, name) &&
        typeof reads[name]?.read === 'function' &&
        Array.isArray(reads[name].selectors),
      'Missing observation: ' + name,
    );
    driverArgs(rule.scope, reads[name].selectors);
  }
  return { ...rule, id: step.id, observe: name };
}

// Prepare all reachable definitions before opening the first target session.
export function prepare(options: Options) {
  const { suite, channel, driver, control, artifactHashes } = options;
  check(
    ['api', 'ui', 'in-process'].includes(channel) && driver.supportedChannels.includes(channel),
    'Unsupported channel',
  );
  check(
    driver.targetId && typeof driver.setup === 'function' && typeof driver.teardown === 'function',
    'Invalid driver',
  );
  const target = suite.targets.find((t) => t.id === driver.targetId);
  check(
    !suite.targets.length ||
      (target && (!target.e2e_channels || target.e2e_channels.includes(channel))),
    'Target or channel outside policy',
  );
  check(Object.keys(artifactHashes).length, 'Missing driver hashes');
  for (const [path, hash] of Object.entries(artifactHashes)) {
    check(
      path.trim() &&
        !Object.hasOwn(suite.artifactHashes, path) &&
        /^sha256:[a-f0-9]{64}$/.test(hash),
      'Invalid or conflicting artifact hash',
    );
  }
  const plans = suite.plans.filter((p) => !control || p.ac.id === control.ref);
  check(plans.length, 'No matching scenario');
  if (control) {
    check(
      plans[0].scenario.steps.some(
        (s) => s.id === control.step && 'observe' in s && !s.precondition,
      ),
      'Control requires a scenario observation',
    );
  }
  const compiled = new Map<Definition, Step[]>();
  function compile(def: Definition) {
    if (compiled.has(def)) {
      return;
    }
    const prior = new Set<string>();
    for (const id of def.setup ?? []) {
      compile(suite.fixtures.get(id)!);
    }
    compiled.set(
      def,
      def.steps.map((step) => {
        if ('fixture' in step) {
          compile(suite.fixtures.get(step.fixture)!);
        } else if ('operation' in step) {
          const name = step.operation;
          check(
            Object.hasOwn(driver.operations, name) && typeof driver.operations[name] === 'function',
            'Missing operation: ' + name,
          );
          driverArgs(step.input);
          prior.add(step.id);
        } else {
          const read = { ...prepareRead(step, options), precondition: step.precondition };
          checkReferences(read, prior);
          return read;
        }
        return step;
      }),
    );
  }
  for (const plan of plans) {
    compile(plan.scenario);
  }
  return { plans, compiled };
}
