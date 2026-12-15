// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { parseArgs } from 'node:util';
import { dirname, basename } from 'node:path';
import { loadStructuredSuite } from './loader.ts';
import { check, hasAssertion } from './values.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    srs: { type: 'string' },
    suite: { type: 'string' },
    'fixture-operation': { type: 'string' },
  },
});
check(
  positionals.length === 1 &&
    positionals[0] === 'check' &&
    values.srs &&
    basename(values.srs) === 'srs.md' &&
    values.suite,
  'Usage: check --srs <path/to/srs.md> --suite <id> [--fixture-operation <name>]',
);
const suite = await loadStructuredSuite({
  root: dirname(values.srs),
  suiteId: values.suite,
  fixtureOperation: values['fixture-operation'],
});
const steps = suite.plans.flatMap((p) => p.scenario.steps);
const fixtureSteps = [...suite.fixtures.values()].flatMap((f) => f.steps);
console.log(
  JSON.stringify(
    {
      suite: suite.id,
      scenarios: suite.plans.length,
      fixtures: suite.fixtures.size,
      steps: steps.length,
      observations: steps.filter((step) => 'observe' in step).length,
      fixtureObservations: fixtureSteps.filter((step) => 'observe' in step).length,
      observationsRequiringSeparation: [...steps, ...fixtureSteps].filter(
        (step) => 'observe' in step && hasAssertion(step.scope),
      ).length,
      files: Object.keys(suite.artifactHashes).length,
    },
    null,
    2,
  ),
);
