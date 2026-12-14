// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { VerificationDiagnostic } from 'extended-srs-core/verification';
import { allowedRelativePath, entryDisposition } from './evidencePolicy.js';
import { withStorageRoot, type StoragePath } from './storageRoot.js';

type SafeResolveResult =
  | { status: 'ok'; fullPath: string; isDirectory: boolean; isFile: boolean }
  | { status: 'missing' }
  | { status: 'unsafe'; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validate a relative path string without touching the filesystem.
 * Rejects empty strings, absolute paths, backslashes, NUL bytes, and `..` segments.
 */
export function parseSafeRelativeSegments(rawPath: string): string[] | null {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    return null;
  }
  const segments = rawPath.split('/').filter((segment) => segment.length > 0 && segment !== '.');
  return allowedRelativePath(
    path.win32.isAbsolute(rawPath) || path.posix.isAbsolute(rawPath),
    /[\\\0]/.test(rawPath),
    segments,
  )
    ? segments
    : null;
}

/**
 * Traverse a relative path one component at a time under a pinned real root,
 * rejecting any symlink along the path or any escape outside the root.
 */
export async function resolveSafePath(root: string, relPath: string): Promise<SafeResolveResult> {
  const segments = parseSafeRelativeSegments(relPath);
  if (!segments) {
    return { status: 'unsafe', reason: `Invalid or unsafe relative path: "${relPath}"` };
  }

  let current = root;
  for (let i = 0; i < segments.length; i += 1) {
    current = path.join(current, segments[i]);
    const relativeToRoot = path.relative(root, current);
    if (
      relativeToRoot === '..' ||
      relativeToRoot.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativeToRoot)
    ) {
      return { status: 'unsafe', reason: `Path escapes SRS root: "${relPath}"` };
    }
    let stat;
    try {
      stat = await fs.lstat(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { status: 'missing' };
      }
      throw error;
    }
    const disposition = entryDisposition(
      stat.isSymbolicLink(),
      stat.isDirectory(),
      i === segments.length - 1,
    );
    if (disposition === 'unsafe') {
      return { status: 'unsafe', reason: `Symlink is not allowed in path: "${relPath}"` };
    }
    if (disposition === 'ok') {
      return {
        status: 'ok',
        fullPath: current,
        isDirectory: stat.isDirectory(),
        isFile: stat.isFile(),
      };
    }
    if (disposition === 'missing') {
      return { status: 'missing' };
    }
  }

  return { status: 'missing' };
}

function getDomainModel(srs: unknown): Record<string, unknown> | undefined {
  if (!isRecord(srs)) {
    return undefined;
  }
  if (isRecord(srs['domain-model'])) {
    return srs['domain-model'];
  }
  if (isRecord(srs['domain_model'])) {
    return srs['domain_model'];
  }
  return undefined;
}

export function extractFormalModelPaths(srs: unknown): string[] {
  const domainModel = getDomainModel(srs);
  if (!domainModel || !Array.isArray(domainModel.formal_models)) {
    return [];
  }

  const paths = new Set<string>();
  for (const model of domainModel.formal_models) {
    if (!isRecord(model) || !Array.isArray(model.files)) {
      continue;
    }
    for (const file of model.files) {
      if (isRecord(file) && typeof file.path === 'string' && file.path.length > 0) {
        paths.add(file.path);
      }
    }
  }
  return Array.from(paths);
}

export function hasFormalModels(srs: unknown): boolean {
  const domainModel = getDomainModel(srs);
  return Boolean(
    domainModel && Array.isArray(domainModel.formal_models) && domainModel.formal_models.length > 0,
  );
}

export interface LoadedFormalModelFiles {
  fileContents: Record<string, string>;
  diagnostics: VerificationDiagnostic[];
}

export async function loadFormalModelFiles(
  projectPath: StoragePath,
  srs: unknown,
): Promise<LoadedFormalModelFiles> {
  const modelPaths = extractFormalModelPaths(srs);
  const fileContents: Record<string, string> = {};
  const diagnostics: VerificationDiagnostic[] = [];

  if (modelPaths.length === 0) {
    return { fileContents, diagnostics };
  }

  await withStorageRoot(projectPath, async (pinned) => {
    for (const relPath of modelPaths) {
      const resolved = await resolveSafePath(pinned.path, relPath);
      if (resolved.status === 'unsafe') {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_UNSAFE_PATH',
          message: resolved.reason,
          path: relPath,
        });
        continue;
      }
      if (resolved.status === 'missing' || !resolved.isFile) {
        continue;
      }
      fileContents[relPath] = await fs.readFile(resolved.fullPath, 'utf8');
    }
  });

  return { fileContents, diagnostics };
}

export function getVerificationEvidenceDir(srs: unknown): string | undefined {
  if (!isRecord(srs) || !isRecord(srs.manifest)) {
    return undefined;
  }
  const dir = srs.manifest.verification_evidence_dir;
  return typeof dir === 'string' && dir.trim().length > 0 ? dir.trim() : undefined;
}

export function hasVerificationPolicy(srs: unknown): boolean {
  if (!isRecord(srs)) {
    return false;
  }
  return isRecord(srs['verification-policy']) || isRecord(srs['verification_policy']);
}

async function collectEvidenceFiles(
  root: string,
  dirFullPath: string,
  relPrefix: string,
  out: Array<{ relPath: string; fullPath: string }>,
): Promise<void> {
  const entries = await fs.readdir(dirFullPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const childFull = path.join(dirFullPath, entry.name);
    const childRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const stat = await fs.lstat(childFull);
    if (stat.isSymbolicLink()) {
      continue;
    }
    if (stat.isDirectory()) {
      await collectEvidenceFiles(root, childFull, childRel, out);
    } else if (stat.isFile() && (entry.name.endsWith('.json') || entry.name.endsWith('.jsonl'))) {
      out.push({ relPath: childRel, fullPath: childFull });
    }
  }
}

export interface LoadedVerificationEvidence {
  evidenceDir?: string;
  outcomes: unknown[];
  filesRead: string[];
  currentHashes: Record<string, string>;
  diagnostics: VerificationDiagnostic[];
}

export async function loadVerificationEvidence(
  projectPath: StoragePath,
  srs: unknown,
): Promise<LoadedVerificationEvidence> {
  const evidenceDir = getVerificationEvidenceDir(srs);
  const outcomes: unknown[] = [];
  const filesRead: string[] = [];
  const currentHashes: Record<string, string> = {};
  const diagnostics: VerificationDiagnostic[] = [];

  if (!evidenceDir) {
    return { outcomes, filesRead, currentHashes, diagnostics };
  }

  await withStorageRoot(projectPath, async (pinned) => {
    const resolvedDir = await resolveSafePath(pinned.path, evidenceDir);
    if (resolvedDir.status === 'unsafe') {
      diagnostics.push({
        severity: 'error',
        code: 'VERIFICATION_EVIDENCE_UNSAFE_DIR',
        message: resolvedDir.reason,
        path: 'manifest.verification_evidence_dir',
      });
      return;
    }
    if (resolvedDir.status === 'missing' || !resolvedDir.isDirectory) {
      return;
    }

    const evidenceFiles: Array<{ relPath: string; fullPath: string }> = [];
    await collectEvidenceFiles(pinned.path, resolvedDir.fullPath, evidenceDir, evidenceFiles);

    for (const file of evidenceFiles) {
      filesRead.push(file.relPath);
      const raw = await fs.readFile(file.fullPath, 'utf8');
      if (file.relPath.endsWith('.jsonl')) {
        const lines = raw.split(/\r?\n/);
        for (let i = 0; i < lines.length; i += 1) {
          const trimmed = lines[i].trim();
          if (trimmed.length === 0) {
            continue;
          }
          try {
            outcomes.push(JSON.parse(trimmed));
          } catch (error) {
            diagnostics.push({
              severity: 'error',
              code: 'VERIFICATION_EVIDENCE_PARSE_ERROR',
              message: `Failed to parse JSONL line ${i + 1} in "${file.relPath}": ${
                error instanceof Error ? error.message : String(error)
              }`,
              path: `${file.relPath}:${i + 1}`,
            });
          }
        }
      } else {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            outcomes.push(...parsed);
          } else {
            outcomes.push(parsed);
          }
        } catch (error) {
          diagnostics.push({
            severity: 'error',
            code: 'VERIFICATION_EVIDENCE_PARSE_ERROR',
            message: `Failed to parse JSON in "${file.relPath}": ${
              error instanceof Error ? error.message : String(error)
            }`,
            path: file.relPath,
          });
        }
      }
    }

    const artifactPaths = new Set<string>();
    for (const outcome of outcomes) {
      if (isRecord(outcome) && isRecord(outcome.artifact_hashes)) {
        for (const artifactPath of Object.keys(outcome.artifact_hashes)) {
          artifactPaths.add(artifactPath);
        }
      }
    }

    for (const artifactPath of artifactPaths) {
      const resolvedArtifact = await resolveSafePath(pinned.path, artifactPath);
      if (resolvedArtifact.status === 'unsafe') {
        diagnostics.push({
          severity: 'error',
          code: 'VERIFICATION_ARTIFACT_UNSAFE_PATH',
          message: resolvedArtifact.reason,
          path: artifactPath,
        });
        continue;
      }
      if (resolvedArtifact.status === 'missing' || !resolvedArtifact.isFile) {
        continue;
      }
      const buffer = await fs.readFile(resolvedArtifact.fullPath);
      const digest = createHash('sha256').update(buffer).digest('hex');
      currentHashes[artifactPath] = `sha256:${digest}`;
    }
  });

  return { evidenceDir, outcomes, filesRead, currentHashes, diagnostics };
}
