// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { normalizeSrsForVerification, parseExtendedSRS } from 'extended-srs-core';
import type { AcceptanceScenario } from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sha256File(filePath: string): string {
  const buf = readFileSync(filePath);
  const digest = createHash('sha256').update(buf).digest('hex');
  return `sha256:${digest}`;
}

export function computeArtifactHashes(
  projectRoot: string,
  filePaths: readonly string[],
): Record<string, string> {
  const hashes: Record<string, string> = {};
  const absRoot = resolve(projectRoot);
  for (const filePath of filePaths) {
    const absPath = resolve(absRoot, filePath);
    const relPath = relative(absRoot, absPath).split('\\').join('/');
    hashes[relPath] = sha256File(absPath);
  }
  return hashes;
}

export function extractAcceptanceScenariosFromSrs(srs: unknown): AcceptanceScenario[] {
  const normalized = normalizeSrsForVerification(srs);
  return normalized.acceptanceCriteria.map((ac) => ({
    id: ac.id,
    ucId: ac.ucId,
    useCaseName: ac.useCaseName,
    scenario: ac.scenario,
    givenSteps: ac.givenSteps,
    whenSteps: ac.whenSteps,
    thenSteps: ac.thenSteps,
    flowPath: ac.flowPath,
  }));
}

export function loadAcceptanceScenariosFromFile(srsFilePath: string): {
  srs: Record<string, unknown>;
  scenarios: AcceptanceScenario[];
} {
  const markdown = readFileSync(srsFilePath, 'utf8');
  const parsed = parseExtendedSRS(markdown);
  const srs = parsed && isRecord(parsed.srsData) ? parsed.srsData : {};
  return {
    srs,
    scenarios: extractAcceptanceScenariosFromSrs(srs),
  };
}
