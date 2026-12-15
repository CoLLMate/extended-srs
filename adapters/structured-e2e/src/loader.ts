// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import {
  normalizeSrsForVerification,
  parseExtendedSRS,
  validateVerificationPolicy,
} from 'extended-srs-core';
import { createCoreApi } from 'extended-srs-core/api';
import { extractAcceptanceScenariosFromSrs } from '../../bdd-e2e/src/srsLoader.ts';
import { structuredE2E } from 'extended-srs-core/verification';
import { check, unique } from './values.ts';
import type { Suite } from './types.ts';

function projectFiles(root: string) {
  const base = realpathSync(root);
  const hashes: Record<string, string> = Object.create(null);
  const read = (path: string) => {
    let file = base;
    for (const part of structuredE2E.relativeFile(path).split('/')) {
      file = join(file, part);
      check(!lstatSync(file).isSymbolicLink(), 'Symlink in ' + path);
    }
    check(lstatSync(file).isFile(), 'Not a regular file: ' + path);
    const bytes = readFileSync(file);
    hashes[path] = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
    return bytes.toString('utf8');
  };
  return { hashes, read };
}

export interface LoadOptions {
  root: string;
  suiteId: string;
  /** Name of an operation that expands its input.fixture_id at this point. */
  fixtureOperation?: string;
}

export async function loadStructuredSuite(options: LoadOptions): Promise<Suite> {
  const { root, suiteId, fixtureOperation } = options;
  const { hashes, read } = projectFiles(root);
  const entry = { path: 'srs.md', content: read('srs.md') };
  const files = parseExtendedSRS(entry.content)?.srsData?.manifest?.files ?? [];
  check(Array.isArray(files), 'Invalid manifest.files');
  const documents = [entry, ...files.map((path: string) => ({ path, content: read(path) }))];
  unique(documents, (d) => d.path, 'document');
  const { aggregate } = await createCoreApi().aggregateDocuments(documents);
  check(
    aggregate.validation.isComplete && aggregate.validation.conflicts.length === 0,
    'Invalid or incomplete SRS',
  );
  const policy = normalizeSrsForVerification(aggregate.srs).verificationPolicy;
  const errors = validateVerificationPolicy(policy);
  check(!errors.length, errors.map((e) => e.message).join(', '));
  check(policy?.e2e, 'Missing verification-policy.e2e');
  const suite = policy.e2e.suites.find((s) => s.id === suiteId);
  check(suite, 'Unknown E2E suite: ' + suiteId);
  const { plans, fixtures } = await structuredE2E.resolveSuite(
    suite,
    extractAcceptanceScenariosFromSrs(aggregate.srs),
    read,
    fixtureOperation,
  );
  return {
    id: suiteId,
    plans: plans.map(({ ac, scenario }) => ({ ac, scenario })),
    fixtures,
    targets: policy.targets ?? [],
    artifactHashes: { ...hashes },
  };
}
