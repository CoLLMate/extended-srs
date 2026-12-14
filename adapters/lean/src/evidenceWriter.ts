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
import type { LeanLane, LoadedSrsProject } from './types.ts';

export interface BuildLeanOutcomeParams {
  project: LoadedSrsProject;
  lane: LeanLane;
  toolName: string;
  toolVersion?: string;
  target?: string;
  outcomes: VerificationOutcomeEntry[];
  artifactPaths: string[];
  ranAt?: string;
}

/**
 * Build a schema-valid `VerificationOutcome` JSON object with real SHA-256 `artifact_hashes`.
 */
export async function buildLeanOutcome(
  params: BuildLeanOutcomeParams,
): Promise<VerificationOutcome> {
  const { project, lane, toolName, toolVersion, target, outcomes, artifactPaths, ranAt } = params;

  const allArtifacts = [...project.srsFiles, ...artifactPaths];
  const artifactHashes = await computeArtifactHashes(project.projectRoot, allArtifacts);

  const outcome: VerificationOutcome = {
    schema_version: '1.0',
    lane,
    ...(target ? { target } : {}),
    tool: {
      name: toolName,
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

export async function writeLeanOutcome(
  projectRoot: string,
  evidenceDir: string,
  outcome: VerificationOutcome,
  fileName: string,
): Promise<string> {
  const targetDir = path.join(projectRoot, evidenceDir);
  await fs.mkdir(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, fileName);
  await fs.writeFile(targetPath, `${JSON.stringify(outcome, null, 2)}\n`, 'utf8');
  return targetPath;
}
