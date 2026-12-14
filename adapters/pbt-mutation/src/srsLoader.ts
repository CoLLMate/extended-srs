// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parseExtendedSRS } from 'extended-srs-core';
import {
  deriveVerificationProperties,
  normalizeSrsForVerification,
  type VerificationOutcome,
} from 'extended-srs-core/verification';
import type { SrsVerificationContext } from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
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

function extractMutationThreshold(policy: Record<string, unknown> | undefined): number {
  if (!policy) {
    return 80;
  }
  let mutationSection: Record<string, unknown> | undefined;
  if (isRecord(policy.mutation)) {
    mutationSection = policy.mutation;
  } else if (isRecord(policy['x-mutation'])) {
    mutationSection = policy['x-mutation'];
  }
  if (!mutationSection) {
    return 80;
  }
  return (
    asFiniteNumber(mutationSection.threshold) ??
    asFiniteNumber(mutationSection.min_score) ??
    asFiniteNumber(mutationSection.minScore) ??
    80
  );
}

function extractTargetIds(policy: Record<string, unknown> | undefined): string[] {
  if (!policy || !Array.isArray(policy.targets)) {
    return [];
  }
  const ids: string[] = [];
  for (const target of policy.targets) {
    if (!isRecord(target)) {
      continue;
    }
    const id = asNonEmptyString(target.id);
    if (id) {
      ids.push(id);
    }
  }
  return ids;
}

export function loadSrsVerificationContext(srsFilePath: string): SrsVerificationContext {
  const markdown = readFileSync(srsFilePath, 'utf8');
  const parsed = parseExtendedSRS(markdown);
  const srs = parsed && isRecord(parsed.srsData) ? parsed.srsData : {};
  const normalized = normalizeSrsForVerification(srs);

  const verificationEvidenceDir = normalized.verificationEvidenceDir ?? '.verification/evidence';
  const policy = normalized.verificationPolicy as Record<string, unknown> | undefined;

  return {
    srs,
    properties: deriveVerificationProperties(srs),
    verificationEvidenceDir,
    mutationThreshold: extractMutationThreshold(policy),
    targets: extractTargetIds(policy),
  };
}

export function writeVerificationOutcome(outputPath: string, outcome: VerificationOutcome): void {
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(outcome, null, 2)}\n`, 'utf8');
}
