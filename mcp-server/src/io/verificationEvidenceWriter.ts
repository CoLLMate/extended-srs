// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import * as fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { evidenceWritePath } from './evidencePolicy.js';
import { withStorageRoot, type StoragePath } from './storageRoot.js';
import {
  getVerificationEvidenceDir,
  parseSafeRelativeSegments,
  resolveSafePath,
} from './verificationStorage.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const SAFE_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function sanitizeEvidenceFilename(rawFilename: string): string {
  const trimmed = rawFilename.trim();
  if (
    trimmed.length === 0 ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    !SAFE_FILENAME_RE.test(trimmed)
  ) {
    throw new Error(`Invalid or unsafe evidence filename: "${rawFilename}"`);
  }
  return trimmed.endsWith('.json') ? trimmed : `${trimmed}.json`;
}

function sanitizeSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function buildDefaultEvidenceFilename(outcome: Record<string, unknown>): string {
  const lane = sanitizeSegment(String(outcome.lane ?? 'unknown')) || 'unknown';
  const toolObj = isRecord(outcome.tool) ? outcome.tool : {};
  const tool = sanitizeSegment(String(toolObj.name ?? 'adapter')) || 'adapter';
  const ranAt = sanitizeSegment(String(outcome.ran_at ?? new Date().toISOString())) || 'run';
  return `${lane}-${tool}-${ranAt}.json`;
}

export async function readSafeVerificationOutcomeFile(
  projectPath: StoragePath,
  filePath: string,
): Promise<unknown> {
  return withStorageRoot(projectPath, async (pinned) => {
    const resolved = await resolveSafePath(pinned.path, filePath);
    if (resolved.status === 'unsafe') {
      throw new Error(resolved.reason);
    }
    if (resolved.status === 'missing' || !resolved.isFile) {
      throw new Error(`Verification outcome file not found: "${filePath}"`);
    }
    const raw = await fs.readFile(resolved.fullPath, 'utf8');
    try {
      return JSON.parse(raw) as unknown;
    } catch (error) {
      throw new Error(
        `Failed to parse JSON in "${filePath}": ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }
  });
}

export async function writeVerificationOutcome(
  projectPath: StoragePath,
  srs: unknown,
  outcome: Record<string, unknown>,
  errors: number,
  filename?: string,
): Promise<{ relPath: string }> {
  const evidenceDir = getVerificationEvidenceDir(srs);
  if (!evidenceDir) {
    throw new Error('manifest.verification_evidence_dir is not configured in the SRS project');
  }
  const dirSegments = parseSafeRelativeSegments(evidenceDir);
  if (!dirSegments) {
    throw new Error(`Invalid or unsafe manifest.verification_evidence_dir: "${evidenceDir}"`);
  }
  const safeFilename =
    filename !== undefined
      ? sanitizeEvidenceFilename(filename)
      : buildDefaultEvidenceFilename(outcome);

  const relPath = evidenceWritePath(errors, dirSegments, safeFilename);
  if (!relPath) {
    throw new Error('Invalid evidence write request');
  }
  return withStorageRoot(projectPath, async (pinned) => {
    const response = execFileSync(
      process.execPath,
      [fileURLToPath(new URL('./documentStorageWorker.js', import.meta.url))],
      {
        cwd: pinned.path,
        input: JSON.stringify({
          operation: 'write-evidence',
          file: relPath,
          content: JSON.stringify(outcome, null, 2) + '\n',
        }),
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe', pinned.directory.fd],
        timeout: pinned.workerTimeout(),
        killSignal: 'SIGKILL',
      },
    );
    const result = JSON.parse(response);
    if (result.error) {
      throw Object.assign(new Error(result.error.message), { code: result.error.code });
    }
    return { relPath };
  });
}
