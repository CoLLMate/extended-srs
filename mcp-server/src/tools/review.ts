// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import type {
  E2EReviewRecord,
  E2EWorkflowContext,
  ReviewSubmission,
  ReviewResolution,
} from 'extended-srs-core/api';
import { core } from '../core.js';
import { aggregateSRS } from '../io/project.js';
import { e2eReviewHashes } from './e2eTraceability.js';
import {
  assertReviewElementId,
  readReviews,
  nextReviewId,
  writeReview,
} from '../io/reviewStorage.js';
import { prepareStatusChange, applyStatusChange } from './lifecycle.js';
import { readSubmissionSubject } from '../io/gitHistory.js';
import { commitFile } from '../io/git.js';
import { withRuleResult } from '../protocol/result.js';
import { notifyReviewEvent } from '../integrations/reviewNotifications.js';
import { withMutation } from '../io/mutation.js';
import {
  evaluateProjectVerification,
  hasAnyVerificationConfig,
  workflowUsesVerificationChecks,
} from './verification.js';

export async function handleSubmitForReview(projectPath: string, args: ReviewSubmission) {
  const result = await withRuleResult(() =>
    withMutation(
      projectPath,
      async (root) => {
        assertReviewElementId(args.element_id);
        const srs = (await aggregateSRS(root)).srs;
        const record: E2EReviewRecord = core.createReview(srs, args, {
          id: await nextReviewId(root, args.element_id),
          actor: process.env.USER_ID || process.env.USER || 'agent',
          timestamp: new Date().toISOString(),
        });
        const hash = (await e2eReviewHashes(root, srs, args.element_id))?.get(args.element_id);
        const consistency = args.consistency_check_result;
        if (
          consistency &&
          typeof consistency === 'object' &&
          'e2e_review_hash' in consistency &&
          consistency.e2e_review_hash !== hash
        ) {
          throw new Error('Structured E2E changed since inspection; inspect the scenarios again');
        }
        if (hash) {
          record.e2e_review_hash = hash;
        }
        const reviewId = await writeReview(root, args.element_id, record, true);
        const commitSha = commitFile(
          root,
          `reviews/${args.element_id}/${String(reviewId).padStart(4, '0')}.json`,
          `review: submit ${args.element_id} for ${args.gate_type} review (#${reviewId})`,
        );
        let verificationAttachment:
          | {
              summary: unknown;
              gaps: unknown;
              stale_outcomes: unknown;
              controls: unknown;
              missing_negative_controls: unknown;
              failed_or_stale_controls: unknown;
              checks: Record<string, boolean>;
            }
          | undefined;
        if (hasAnyVerificationConfig(srs)) {
          const evaluated = await evaluateProjectVerification(root, srs);
          if (evaluated.hasVerification) {
            verificationAttachment = {
              summary: evaluated.evaluation.summary,
              gaps: evaluated.evaluation.gaps,
              stale_outcomes: evaluated.evaluation.freshness.filter((f) => f.stale),
              controls: evaluated.evaluation.controls,
              missing_negative_controls: evaluated.evaluation.missing_negative_controls,
              failed_or_stale_controls: evaluated.evaluation.controls.filter(
                (c) => c.status !== 'passed',
              ),
              checks: evaluated.checks,
            };
          }
        }
        return {
          success: true,
          review_id: reviewId,
          element_id: args.element_id,
          gate_type: args.gate_type,
          gate_id: record.gate_id,
          ...(hash ? { e2e_review_hash: hash } : {}),
          commit_sha: commitSha,
          ...(verificationAttachment ? { verification: verificationAttachment } : {}),
        };
      },
      true,
    ),
  );
  if (result.success && 'review_id' in result) {
    await notifyReviewEvent('review_submitted', args.element_id, result.review_id, {
      gate_type: args.gate_type,
    });
  }
  return result;
}

export async function handleGetReviewHistory(projectPath: string, args: { element_id: string }) {
  return withRuleResult(async () => {
    const records: E2EReviewRecord[] = await readReviews(projectPath, args.element_id);
    const hashes = new Map(records.map((record) => [record.review_id, record.e2e_review_hash]));
    const reviews = core.getReviewHistory(records).map((entry) => {
      const hash = hashes.get(entry.review_id);
      return hash ? { ...entry, e2e_review_hash: hash } : entry;
    });
    return { success: true, reviews };
  });
}

async function resolve(
  projectPath: string,
  args: ReviewResolution,
  decision: 'approved' | 'rejected',
) {
  const result = await withRuleResult(() =>
    withMutation(projectPath, async (root) => {
      assertReviewElementId(args.element_id);
      const reviews = await readReviews(root, args.element_id);
      const srs = (await aggregateSRS(root)).srs;
      let effectiveArgs = args;
      if (decision === 'approved' && workflowUsesVerificationChecks(srs)) {
        const evaluated = await evaluateProjectVerification(root, srs);
        effectiveArgs = {
          ...args,
          checks: {
            ...args.checks,
            ...evaluated.checks,
          },
        };
      }
      const original = reviews.find(
        (r) => r.review_id === args.review_id && r.element_id === args.element_id,
      );
      const subject =
        decision === 'approved' && original && original.subject === undefined
          ? readSubmissionSubject(root, original)
          : undefined;
      const submitted =
        subject === undefined
          ? reviews
          : reviews.map((r) => (r === original ? { ...r, subject } : r));
      const hashes =
        decision === 'approved' ? await e2eReviewHashes(root, srs, args.element_id) : undefined;
      const context: E2EWorkflowContext = { e2eReviewHashes: hashes };
      const resolution = core.resolveReview(
        srs,
        submitted,
        effectiveArgs,
        decision,
        {
          actor: process.env.USER_ID || process.env.USER || args.reviewer_role || 'human',
          timestamp: new Date().toISOString(),
        },
        context,
      );
      // Validate configured status changes before saving approval. Include the
      // candidate decision so core can check all gates and dependency rules.
      const prepared =
        resolution.new_status && !resolution.transition_pending
          ? await prepareStatusChange(
              root,
              { element_id: args.element_id, new_status: resolution.new_status },
              {
                reviews: reviews.map((review) =>
                  review.review_id === args.review_id ? resolution.review : review,
                ),
              },
              `review #${args.review_id} approved`,
            )
          : undefined;
      await writeReview(root, args.element_id, resolution.review, false, original!);
      const commitSha = commitFile(
        root,
        `reviews/${args.element_id}/${String(args.review_id).padStart(4, '0')}.json`,
        `review: ${decision === 'approved' ? 'approve' : 'reject'} ${args.element_id} (#${args.review_id})${args.reason ? `: ${args.reason}` : ''}`,
      );
      let transition;
      if (prepared) {
        try {
          transition = await applyStatusChange(prepared);
        } catch (error) {
          // Approval is durable even if the document changed concurrently.
          // Report the partial result; the caller can retry set_element_status.
          return {
            success: false,
            review_saved: true,
            review_id: args.review_id,
            status: decision,
            error: error instanceof Error ? error.message : String(error),
            commit_sha: commitSha,
          };
        }
      }
      return {
        success: true,
        review_id: args.review_id,
        element_id: args.element_id,
        status: decision,
        ...(decision === 'rejected'
          ? { reason: args.reason, requested_changes: args.requested_changes }
          : {}),
        ...(resolution.transition_pending
          ? { transition_pending: resolution.transition_pending }
          : {}),
        ...(transition ? { transition } : {}),
        commit_sha: commitSha,
      };
    }),
  );
  if (result.success) {
    await notifyReviewEvent(
      decision === 'approved' ? 'review_approved' : 'review_rejected',
      args.element_id,
      args.review_id,
      decision === 'rejected' ? { reason: args.reason } : undefined,
    );
  }
  return result;
}

export async function handleApproveReview(projectPath: string, args: ReviewResolution) {
  return resolve(projectPath, args, 'approved');
}

export async function handleRejectReview(
  projectPath: string,
  args: ReviewResolution & { reason: string },
) {
  return resolve(projectPath, args, 'rejected');
}
