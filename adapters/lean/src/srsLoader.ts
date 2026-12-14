// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { createCoreApi } from 'extended-srs-core/api';
import {
  deriveVerificationProperties,
  normalizeSrsForVerification,
} from 'extended-srs-core/verification';
import type { LoadedSrsProject } from './types.ts';

export function toPosixPath(p: string): string {
  return p.split(path.sep).join('/');
}

async function collectMarkdownFiles(root: string, dir: string, out: string[]): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectMarkdownFiles(root, full, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push(toPosixPath(path.relative(root, full)));
    }
  }
}

export async function loadSrsProject(projectOrFilePath: string): Promise<LoadedSrsProject> {
  const resolved = path.resolve(projectOrFilePath);
  const stat = await fs.stat(resolved);
  const projectRoot = stat.isDirectory() ? resolved : path.dirname(resolved);

  const srsFiles: string[] = [];
  if (stat.isFile()) {
    srsFiles.push(toPosixPath(path.relative(projectRoot, resolved)));
  } else {
    await collectMarkdownFiles(projectRoot, projectRoot, srsFiles);
  }

  if (srsFiles.length === 0) {
    throw new Error(`No .md files found under "${projectRoot}"`);
  }

  const core = createCoreApi();
  const docs = await Promise.all(
    srsFiles.map(async (rel) => ({
      path: rel,
      content: await fs.readFile(path.join(projectRoot, rel), 'utf8'),
    })),
  );

  const project = await core.aggregateDocuments(docs, { allowStandalone: true });
  const srs = project.aggregate.srs as Record<string, unknown>;
  const normalized = normalizeSrsForVerification(srs);

  return {
    projectRoot,
    srs,
    srsFiles,
    formalModels: normalized.formalModels.filter((m) => m.language === 'quint'),
    derivedProperties: deriveVerificationProperties(srs),
    policy: normalized.verificationPolicy,
    evidenceDir: normalized.verificationEvidenceDir ?? 'verification/evidence',
  };
}

export async function computeFileSha256(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return `sha256:${createHash('sha256').update(buf).digest('hex')}`;
}

export async function computeArtifactHashes(
  projectRoot: string,
  relPaths: readonly string[],
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(relPaths.map(toPosixPath))).sort();
  const hashes: Record<string, string> = {};
  for (const rel of unique) {
    const full = path.join(projectRoot, rel);
    try {
      const stat = await fs.stat(full);
      if (stat.isFile()) {
        hashes[rel] = await computeFileSha256(full);
      }
    } catch {
      // Skip missing files
    }
  }
  return hashes;
}
