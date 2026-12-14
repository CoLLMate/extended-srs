// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { isDeepStrictEqual } from 'node:util';
import type { CoreDocument, ReviewRecord } from 'extended-srs-core/api';
import { git, literalPath } from './git.js';
import type { StorageRoot } from './storageRoot.js';

export interface GitCommit {
  sha: string;
  parent: string;
  author: string;
  date: string;
  message: string;
}

/** First-parent order represents the successive project snapshots on this branch. */
export function readCommits(projectPath: StorageRoot, since?: string): GitCommit[] {
  let raw: string;
  try {
    raw = git(
      [
        'log',
        '--first-parent',
        '-z',
        '--format=%H%x00%P%x00%an%x00%aI%x00%s',
        ...(since ? [`--since=${since}`] : []),
        '--',
        '*.md',
      ],
      projectPath,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'UNSAFE_SRS_PATH') {
      throw error;
    }
    return [];
  }
  const fields = raw.split('\0');
  const commits: GitCommit[] = [];
  for (let i = 0; i + 4 < fields.length; i += 5) {
    commits.push({
      sha: fields[i],
      parent: fields[i + 1].split(' ')[0],
      author: fields[i + 2],
      date: fields[i + 3],
      message: fields[i + 4],
    });
  }
  return commits;
}

/** Read committed regular files under the selected SRS root, including deleted/renamed documents. */
export function readSnapshot(projectPath: StorageRoot, sha: string): CoreDocument[] {
  const entries = git(['ls-tree', '-r', '-z', sha, '--', '.'], projectPath)
    .split('\0')
    .filter(Boolean);
  return entries.flatMap((entry) => {
    const separator = entry.indexOf('\t');
    const metadata = entry.slice(0, separator);
    const filename = entry.slice(separator + 1);
    if (
      !/^100(644|755) blob /.test(metadata) ||
      !filename.endsWith('.md') ||
      filename.split('/').includes('node_modules')
    ) {
      return [];
    }
    return [{ path: filename, content: git(['show', `${sha}:./${filename}`], projectPath) }];
  });
}

export function changedFilesSummary(
  projectPath: StorageRoot,
  commit: GitCommit,
  files: string[],
): string {
  const paths = files.map(literalPath);
  if (!commit.parent) {
    return '(initial commit)';
  }
  return git(['diff', '--stat', commit.parent, commit.sha, '--', ...paths], projectPath).trim();
}

/** Submission commits contain the review JSON, even when the SRS itself had uncommitted edits. */
export function readSubmissionSubject(root: StorageRoot, review: ReviewRecord): string | undefined {
  if (!review.submitted_at || !review.submitted_by || review.status !== 'pending') {
    return undefined;
  }
  const file = `reviews/${review.element_id}/${String(review.review_id).padStart(4, '0')}.json`;
  const spec = literalPath(file);
  try {
    if (git(['rev-parse', '--is-shallow-repository'], root).trim() !== 'false') {
      return undefined;
    }
    const additions = git(
      [
        'log',
        '--full-history',
        '--no-merges',
        '--no-renames',
        '--diff-filter=A',
        '-2',
        '--format=%H%x09%s',
        '--',
        spec,
      ],
      root,
    )
      .trim()
      .split('\n');
    if (additions.length !== 1) {
      return undefined;
    }
    const [sha, message] = additions[0].split('\t');
    if (
      message !==
      `review: submit ${review.element_id} for ${review.gate_type} review (#${review.review_id})`
    ) {
      return undefined;
    }
    const entry = git(['ls-tree', '-z', sha, '--', spec], root);
    const blob = /^100(?:644|755) blob ([0-9a-f]+)\t/.exec(entry)?.[1];
    if (!blob) {
      return undefined;
    }
    const { subject, ...original } = JSON.parse(git(['cat-file', 'blob', blob], root));
    return typeof subject === 'string' && isDeepStrictEqual(original, review) ? subject : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'UNSAFE_SRS_PATH') {
      throw error;
    }
    return undefined;
  }
}
