// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { buildVerificationOutcome, writeVerificationOutcome } from './evidenceWriter.ts';
import { deriveQuintPlan, generateAllTlaCfgs } from './planGenerator.ts';
import { executeQuintPlan } from './runner.ts';
import { loadSrsProject } from './srsLoader.ts';
import { checkFormalModelSyntax } from './syntaxChecker.ts';
import type { AdapterRunResult, QuintRunOptions } from './types.ts';

export * from './types.ts';
export * from './srsLoader.ts';
export * from './syntaxChecker.ts';
export * from './planGenerator.ts';
export * from './runner.ts';
export * from './evidenceWriter.ts';

/**
 * End-to-end Quint adapter entry point:
 * 1. Load `srs.md` via `extended-srs-core`
 * 2. Check `formalizes[].as` syntax against `.qnt` definitions
 * 3. Derive `QuintPlan`, TLA+ `.cfg` text, and reverse SRS ID map
 * 4. Run Quint (`typecheck`, `test`, `run`, negative controls)
 * 5. Build, validate, and write `VerificationOutcome` JSON with real SHA-256 `artifact_hashes`
 */
export async function runQuintAdapter(
  projectOrFilePath: string,
  options: QuintRunOptions = {},
): Promise<AdapterRunResult> {
  const project = await loadSrsProject(projectOrFilePath);
  const syntaxCheck = await checkFormalModelSyntax(project.projectRoot, project.formalModels);
  const plan = deriveQuintPlan(project);
  const tlaCfgs = generateAllTlaCfgs(plan);

  const execution = await executeQuintPlan(
    project.projectRoot,
    plan,
    syntaxCheck.definitionsByFile,
    options,
  );

  const extraArtifacts = (options.negativeControls ?? []).flatMap((c) => [
    c.file,
    ...(c.artifactPaths ?? []),
  ]);
  const outcome = await buildVerificationOutcome({
    project,
    plan,
    outcomes: execution.outcomes,
    toolVersion: execution.toolVersion,
    extraArtifactPaths: extraArtifacts,
  });

  const evidencePath = await writeVerificationOutcome(
    project.projectRoot,
    plan.evidence_dir,
    outcome,
    options.evidenceFileName,
  );

  if (options.writePlanArtifacts) {
    const planDir = path.join(project.projectRoot, plan.evidence_dir);
    await fs.writeFile(
      path.join(planDir, 'quint-plan.json'),
      `${JSON.stringify(plan, null, 2)}\n`,
      'utf8',
    );
    for (const [cfgName, cfgText] of Object.entries(tlaCfgs)) {
      await fs.writeFile(path.join(planDir, cfgName), cfgText, 'utf8');
    }
  }

  return {
    plan,
    tlaCfgs,
    syntaxCheck,
    outcome,
    evidencePath,
    counterexamples: execution.counterexamples,
    executionErrors: execution.executionErrors,
    typecheckPassed: execution.typecheckPassed,
    testsPassed: execution.testsPassed,
  };
}
