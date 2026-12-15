// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import {
  SRSRuleError,
  type LifecycleContext,
  type E2EWorkflowContext,
  type LifecycleRequest,
  type StatusChange,
  type DependencyEvidence,
} from 'extended-srs-core/api';
import { VERIFICATION_AUTOMATED_CHECKS } from 'extended-srs-core/verification';
import { core } from '../core.js';
import { installDocumentChange } from '../io/documentStorage.js';
import { aggregateSRS, readOrderedDocuments } from '../io/project.js';
import { readReviews } from '../io/reviewStorage.js';
import { e2eReviewHashes } from './e2eTraceability.js';
import { commitFile } from '../io/git.js';
import { withRuleResult } from '../protocol/result.js';
import { openStorageRoot, type StorageRoot, type StoragePath } from '../io/storageRoot.js';
import { withMutation } from '../io/mutation.js';
import { evaluateProjectVerification, workflowUsesVerificationChecks } from './verification.js';

const VERIFICATION_CHECK_SET = new Set<string>(VERIFICATION_AUTOMATED_CHECKS);

function requiredVerificationChecksForTransition(srs: unknown, from: string, to: string): string[] {
  if (!srs || typeof srs !== 'object') {
    return [];
  }
  const workflow = (srs as Record<string, unknown>).workflow;
  if (!workflow || typeof workflow !== 'object') {
    return [];
  }
  const config = (workflow as Record<string, unknown>).config;
  if (!config || typeof config !== 'object') {
    return [];
  }
  const gates = (config as Record<string, unknown>).approval_gates;
  if (!Array.isArray(gates)) {
    return [];
  }
  const op = `${from}_to_${to}`;
  const statusOp = `status_${op}`;
  const required = new Set<string>();
  for (const gate of gates) {
    if (!gate || typeof gate !== 'object') {
      continue;
    }
    const g = gate as Record<string, unknown>;
    if (g.blocking === false) {
      continue;
    }
    const requiredFor = Array.isArray(g.required_for) ? (g.required_for as string[]) : [];
    const onApproval =
      typeof g.on_approval_status_transition === 'string' ? g.on_approval_status_transition : '';
    const applies =
      requiredFor.length > 0
        ? requiredFor.includes(op) || requiredFor.includes(statusOp)
        : onApproval === to;
    if (!applies || !Array.isArray(g.automated_checks)) {
      continue;
    }
    for (const check of g.automated_checks) {
      if (typeof check === 'string' && VERIFICATION_CHECK_SET.has(check)) {
        required.add(check);
      }
    }
  }
  return Array.from(required);
}

export async function prepareStatusChange(
  projectPath: StoragePath,
  request: LifecycleRequest,
  context: LifecycleContext = {},
  auditNote = request.reason,
) {
  const root = await openStorageRoot(projectPath);
  try {
    const snapshot = await readOrderedDocuments(root);
    const reviews = context.reviews ?? (await readReviews(root, request.element_id));
    const current: LifecycleContext & E2EWorkflowContext = {
      ...context,
      reviews,
      e2eReviewHashes: reviews.length
        ? await e2eReviewHashes(root, snapshot.srs, request.element_id)
        : undefined,
    };
    const change = core.planElementStatusChange(snapshot.documents, request, current);
    if (!change.no_op) {
      const srs = (await aggregateSRS(root)).srs;
      if (workflowUsesVerificationChecks(srs)) {
        const requiredChecks = requiredVerificationChecksForTransition(
          srs,
          change.previous_status,
          change.new_status,
        );
        if (requiredChecks.length > 0) {
          const evaluated = await evaluateProjectVerification(root, srs);
          const failedChecks = requiredChecks.filter((check) => evaluated.checks[check] !== true);
          if (failedChecks.length > 0) {
            throw new SRSRuleError('Required verification checks have not passed', {
              failed_checks: failedChecks,
            });
          }
        }
      }
    }
    return Object.freeze({
      root,
      change: Object.freeze(change),
      auditNote,
    });
  } catch (error) {
    await root.close();
    throw error;
  }
}

export async function applyStatusChange(prepared: {
  root: StorageRoot;
  change: Readonly<StatusChange>;
  auditNote?: string;
}) {
  const { root, change, auditNote } = prepared;
  try {
    let commitSha: string | null = null;
    if (!change.no_op) {
      await installDocumentChange(root, change);
      commitSha = commitFile(
        root,
        change.file,
        `lifecycle: ${change.element_id} ${change.previous_status} → ${change.new_status}${auditNote ? ` (${auditNote})` : ''}`,
      );
    }
    return {
      success: true,
      element_id: change.element_id,
      previous_status: change.previous_status,
      new_status: change.new_status,
      file: change.file,
      commit_sha: commitSha,
      no_op: change.no_op,
    };
  } finally {
    await root.close();
  }
}

export async function handleSetElementStatus(
  projectPath: string,
  args: {
    element_id: string;
    new_status: string;
    reason?: string;
    dependency_evidence?: DependencyEvidence;
  },
) {
  return withRuleResult(() =>
    withMutation(projectPath, async (root) =>
      applyStatusChange(
        await prepareStatusChange(
          root,
          { element_id: args.element_id, new_status: args.new_status, reason: args.reason },
          { dependency_evidence: args.dependency_evidence },
        ),
      ),
    ),
  );
}

export async function handleApproveElement(
  projectPath: string,
  args: { element_id: string; comment?: string; dependency_evidence?: DependencyEvidence },
) {
  return withRuleResult(() =>
    withMutation(projectPath, async (root) =>
      applyStatusChange(
        await prepareStatusChange(
          root,
          { element_id: args.element_id, action: 'approve', reason: args.comment },
          { dependency_evidence: args.dependency_evidence },
          args.comment ?? 'approve_element',
        ),
      ),
    ),
  );
}

export async function handleRejectElement(
  projectPath: string,
  args: { element_id: string; reason: string },
) {
  return withRuleResult(() =>
    withMutation(projectPath, async (root) =>
      applyStatusChange(
        await prepareStatusChange(root, {
          element_id: args.element_id,
          reason: args.reason,
          action: 'reject',
        }),
      ),
    ),
  );
}
