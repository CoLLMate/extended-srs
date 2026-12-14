// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import {
  checkFormalModelSyntax,
  deriveQuintPlan,
  generateAllTlaCfgs,
  loadSrsProject,
  runQuintAdapter,
} from './index.ts';

function usage(): void {
  console.error('Usage: node src/cli.ts <plan|check-syntax|run> <project-or-srs-path>');
}

async function main(): Promise<void> {
  const [command, targetPath] = process.argv.slice(2);
  if (!command || !targetPath) {
    usage();
    process.exitCode = 1;
    return;
  }

  if (command === 'plan') {
    const project = await loadSrsProject(targetPath);
    const plan = deriveQuintPlan(project);
    const cfgs = generateAllTlaCfgs(plan);
    console.log(JSON.stringify({ plan, tla_cfgs: cfgs }, null, 2));
    return;
  }

  if (command === 'check-syntax') {
    const project = await loadSrsProject(targetPath);
    const result = await checkFormalModelSyntax(project.projectRoot, project.formalModels);
    console.log(JSON.stringify(result, null, 2));
    if (!result.valid) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'run') {
    const result = await runQuintAdapter(targetPath);
    console.log(
      JSON.stringify(
        {
          evidencePath: result.evidencePath,
          syntaxValid: result.syntaxCheck.valid,
          typecheckPassed: result.typecheckPassed,
          testsPassed: result.testsPassed,
          outcomeCount: result.outcome.outcomes.length,
          counterexamples: result.counterexamples.map((c) => c.message),
          executionErrors: result.executionErrors.map((e) => e.message),
        },
        null,
        2,
      ),
    );
    const hasOutcomeFailure = result.outcome.outcomes.some((o) =>
      o.control ? o.result !== 'failed' : o.result === 'failed' || o.result === 'error',
    );
    if (
      !result.syntaxCheck.valid ||
      !result.typecheckPassed ||
      !result.testsPassed ||
      result.counterexamples.length > 0 ||
      result.executionErrors.length > 0 ||
      hasOutcomeFailure
    ) {
      process.exitCode = 1;
    }
    return;
  }

  usage();
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
