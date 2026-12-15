// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import Ajv from 'ajv';
import schema from '../../schema/schemas/structured-e2e-suite-schema.json';
import type { E2ESuiteReference } from './types';
import {
  check,
  checkReferences,
  readNumber,
  unique,
  type Definition,
  type Scenario,
  type Step,
} from './structuredSteps';
export * from './structuredSteps';

type Row = { id: string; file: string; ref?: string; uc?: string };
interface Index {
  scenarios: Row[];
  scenario_count?: number;
  scenario_files?: string[];
  fixture_files?: Record<string, string>;
  fixtures?: string[];
}
type Dictionary = { operations: { id: string }[]; observations: { id: string }[] };
const ajv = new Ajv({ strict: false, ownProperties: true });
const validate = Object.fromEntries(
  Object.keys(schema.definitions).map((kind) => [
    kind,
    ajv.compile({ definitions: schema.definitions, $ref: '#/definitions/' + kind }),
  ]),
);

export function relativeFile(path: string) {
  check(
    typeof path === 'string' &&
      !/[:\\\0]/.test(path) &&
      path.split('/').every((s) => s && s !== '.' && s !== '..'),
    'Unsafe relative path: ' + path,
  );
  return path;
}

function sameKeys(actual: string[], expected: string[] | undefined, kind: string) {
  if (expected) {
    check(
      actual.length === expected.length && expected.every((key) => actual.includes(key)),
      kind + ' does not match index',
    );
  }
}

/** Read each declared file through the host's root-confined reader. No driver or filesystem dependency. */
export async function resolveSuite<T extends { id: string; ucId: string }>(
  suite: E2ESuiteReference,
  criteria: T[],
  read: (path: string) => string | Promise<string>,
  fixtureOperation?: string,
) {
  async function json<U>(path: string, kind: keyof typeof schema.definitions): Promise<U> {
    check(path.endsWith('.json'), 'Expected JSON: ' + path);
    const source = await read(relativeFile(path));
    let data: unknown;
    try {
      data = JSON.parse(source, readNumber);
    } catch (error) {
      if (error instanceof Error) {
        error.message =
          (error instanceof RangeError ? 'Use a decimal string in ' : 'Invalid JSON in ') + path;
      }
      throw error;
    }
    const verify = validate[kind];
    check(verify(data), path + ': ' + ajv.errorsText(verify.errors));
    return data as U;
  }
  const acs = unique(criteria, (s) => s.id, 'AC ID');
  const index = await json<Index>(suite.index, 'index');
  const dictionary = await json<Dictionary>(suite.operations, 'dictionary');
  const ops = unique(dictionary.operations, (d) => d.id, 'operation');
  const obs = unique(dictionary.observations, (d) => d.id, 'observation');
  const directory = suite.index.slice(0, suite.index.lastIndexOf('/') + 1);
  const file = (path: string) => directory + relativeFile(path);
  const paths = Array.from(new Set(index.scenarios.map((s) => s.file)));
  sameKeys(paths, index.scenario_files, 'scenario_files');
  check(
    index.scenario_count === undefined || index.scenario_count === index.scenarios.length,
    'Wrong scenario_count',
  );
  const indexed: { path: string; s: Scenario }[] = [];
  for (const path of paths) {
    const { scenarios } = await json<{ scenarios: Scenario[] }>(file(path), 'scenarios');
    for (const s of scenarios) {
      indexed.push({ path, s });
    }
  }
  const definitions = unique(indexed, (d) => d.s.id, 'scenario ID');
  const fixtureFiles = new Map<string, string>();
  const fixtures = new Map<string, Definition>();
  for (const [id, path] of Object.entries(index.fixture_files ?? {})) {
    fixtureFiles.set(id, file(path));
    const fixture = await json<Definition>(file(path), 'fixture');
    check(id === fixture.id, 'Fixture ID mismatch: ' + id);
    fixtures.set(id, fixture);
  }
  sameKeys([...fixtures.keys()], index.fixtures, 'fixtures');
  const visited = new Set<string>();
  const active = new Set<string>();
  function visit(id: string) {
    if (visited.has(id)) {
      return;
    }
    check(!active.has(id), 'Fixture cycle: ' + id);
    const fixture = fixtures.get(id);
    check(fixture, 'Missing fixture: ' + id);
    active.add(id);
    inspect(fixture);
    active.delete(id);
    visited.add(id);
  }
  function inspect(def: Definition) {
    unique(def.steps, (step) => step.id, 'step in ' + def.id);
    const prior = new Set<string>();
    for (const id of def.setup ?? []) {
      visit(id);
    }
    def.steps = def.steps.map((step): Step => {
      if ('fixture' in step) {
        visit(step.fixture);
        return step;
      }
      checkReferences(step, prior);
      if ('operation' in step) {
        check(ops.has(step.operation), 'Unknown operation: ' + step.operation);
        if (step.operation === fixtureOperation) {
          const id = step.input.fixture_id;
          check(typeof id === 'string', 'Missing fixture_id');
          visit(id);
          return { id: step.id, fixture: id };
        }
        prior.add(step.id);
      } else {
        check(obs.has(step.observe), 'Unknown observation: ' + step.observe);
      }
      return step;
    });
  }
  for (const id of fixtures.keys()) {
    visit(id);
  }
  const plans = index.scenarios.map((row) => {
    const item = definitions.get(row.id);
    check(item && item.path === row.file, 'Missing, duplicated or misplaced scenario: ' + row.id);
    definitions.delete(row.id);
    const scenario = item.s;
    const ref = row.ref ?? (suite.ref_prefix ?? '') + row.id;
    const ac = acs.get(ref);
    check(
      ac && (!scenario.uc || scenario.uc === ac.ucId) && (!row.uc || row.uc === ac.ucId),
      'Unknown or inconsistent AC: ' + ref,
    );
    return { ac, scenario, row, file: file(row.file) };
  });
  check(definitions.size === 0, 'Unindexed scenario');
  unique(plans, (p) => p.ac.id, 'AC mapping');
  for (const { scenario, row } of plans) {
    inspect(scenario);
    check(
      scenario.steps.some((step) => 'observe' in step && !step.precondition),
      'No assertion for ' + row.id,
    );
  }
  return { plans, fixtures, fixtureFiles, dictionary };
}
