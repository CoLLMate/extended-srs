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
import type { DerivedTraceConfig, MbtLoadedSrsProject } from './types.ts';

export interface BuildMbtOutcomeParams {
  project: MbtLoadedSrsProject;
  config: DerivedTraceConfig;
  outcomes: VerificationOutcomeEntry[];
  toolVersion?: string;
  target?: string;
  extraArtifactPaths?: string[];
  ranAt?: string;
}

/**
 * Construct a `VerificationOutcome` JSON object with `lane: "mbt"` and real SHA-256
 * `artifact_hashes`, validated against `extended-srs-core`'s schema validator.
 */
export async function buildMbtVerificationOutcome(
  params: BuildMbtOutcomeParams,
): Promise<VerificationOutcome> {
  const { project, config, outcomes, toolVersion, target, extraArtifactPaths = [], ranAt } = params;

  const specFiles = config.rows.map((r) => r.spec);
  const allArtifacts = [...project.srsFiles, ...specFiles, ...extraArtifactPaths];
  const artifactHashes = await computeArtifactHashes(project.projectRoot, allArtifacts);

  const outcome: VerificationOutcome = {
    schema_version: '1.0',
    lane: 'mbt',
    ...(target ? { target } : {}),
    tool: {
      name: 'extended-srs-mbt-adapter',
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
      `Generated MBT VerificationOutcome failed validation: ${errors.map((e) => e.message).join('; ')}`,
    );
  }

  return outcome;
}

export async function writeMbtVerificationOutcome(
  projectRoot: string,
  evidenceDir: string,
  outcome: VerificationOutcome,
  fileName = 'mbt-trace-replay.json',
): Promise<string> {
  const targetDir = path.join(projectRoot, evidenceDir);
  await fs.mkdir(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, fileName);
  await fs.writeFile(targetPath, `${JSON.stringify(outcome, null, 2)}\n`, 'utf8');
  return targetPath;
}
