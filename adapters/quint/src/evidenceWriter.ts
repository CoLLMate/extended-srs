// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  validateVerificationOutcome,
  type VerificationOutcome,
  type VerificationOutcomeEntry,
} from 'extended-srs-core/verification';
import { computeArtifactHashes } from './srsLoader.ts';
import type { LoadedSrsProject, QuintPlan } from './types.ts';

export interface BuildOutcomeParams {
  project: LoadedSrsProject;
  plan: QuintPlan;
  outcomes: VerificationOutcomeEntry[];
  toolVersion?: string;
  extraArtifactPaths?: string[];
  ranAt?: string;
}

/**
 * Construct a `VerificationOutcome` JSON object with real SHA-256 `artifact_hashes`
 * and validate it against `extended-srs-core`'s schema validator.
 */
export async function buildVerificationOutcome(
  params: BuildOutcomeParams,
): Promise<VerificationOutcome> {
  const { project, plan, outcomes, toolVersion, extraArtifactPaths = [], ranAt } = params;

  const modelFiles = plan.models.flatMap((m) => m.files);
  const allArtifacts = [...project.srsFiles, ...modelFiles, ...extraArtifactPaths];
  const artifactHashes = await computeArtifactHashes(project.projectRoot, allArtifacts);

  const outcome: VerificationOutcome = {
    schema_version: '1.0',
    lane: 'model-check',
    tool: {
      name: 'quint',
      ...(toolVersion ? { version: toolVersion } : {}),
    },
    execution_mode: 'rerun',
    ran_at: ranAt ?? new Date().toISOString(),
    artifact_hashes: artifactHashes,
    outcomes,
  };

  const diagnostics = validateVerificationOutcome(outcome, 0);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    throw new Error(
      `Generated VerificationOutcome failed validation: ${errors.map((e) => e.message).join('; ')}`,
    );
  }

  return outcome;
}

/** Write `VerificationOutcome` JSON to `manifest.verification_evidence_dir`. */
export async function writeVerificationOutcome(
  projectRoot: string,
  evidenceDir: string,
  outcome: VerificationOutcome,
  fileName = 'model-check-quint.json',
): Promise<string> {
  const targetDir = path.join(projectRoot, evidenceDir);
  await fs.mkdir(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, fileName);
  await fs.writeFile(targetPath, `${JSON.stringify(outcome, null, 2)}\n`, 'utf8');
  return targetPath;
}
