// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Pure, import-free decision kernels for extended-srs-core/src/rules/.
// Written in the TypeScript subset that leanfran translates to Lean 4.

/** Whether `from → to` is a valid lifecycle edge, including the `draft → approved` shortcut. */
export function lifecycleEdge(from: string, to: string): boolean {
  if (from === 'draft') {
    return to === 'tentative' || to === 'dropped' || to === 'approved';
  }
  if (from === 'tentative') {
    return to === 'approved' || to === 'rejected' || to === 'dropped';
  }
  if (from === 'approved') {
    return to === 'in_progress' || to === 'deferred' || to === 'dropped';
  }
  if (from === 'in_progress') {
    return to === 'in_review' || to === 'blocked';
  }
  if (from === 'blocked') {
    return to === 'in_progress';
  }
  if (from === 'in_review') {
    return to === 'implemented' || to === 'rejected';
  }
  if (from === 'rejected') {
    return to === 'draft';
  }
  if (from === 'implemented') {
    return to === 'verified';
  }
  if (from === 'deferred') {
    return to === 'draft' || to === 'approved' || to === 'dropped';
  }
  return false;
}

/** Whether `status` is a terminal lifecycle state (no outgoing transitions). */
export function isTerminalLifecycleState(status: string): boolean {
  return status === 'verified' || status === 'dropped';
}

/** Pure target state for `approvalTarget(status)` on a valid lifecycle state. */
export function approvalTargetState(status: string): string {
  if (status === 'draft') {
    return 'approved';
  }
  if (status === 'tentative') {
    return 'approved';
  }
  if (status === 'in_progress') {
    return 'in_review';
  }
  if (status === 'in_review') {
    return 'implemented';
  }
  if (status === 'implemented') {
    return 'verified';
  }
  if (status === 'blocked') {
    return 'in_progress';
  }
  if (status === 'rejected') {
    return 'draft';
  }
  return status;
}

/** Pure target state for `rejectionTarget(status, reason)`. */
export function rejectionTargetState(status: string): string {
  if (status === 'rejected') {
    return 'draft';
  }
  return 'rejected';
}

/** Whether every required automated check is present in `passedChecks`. */
export function requiredChecksSatisfied(requiredChecks: string[], passedChecks: string[]): boolean {
  return requiredChecks.every((req) => passedChecks.includes(req));
}

/** Whether automatic approval is permitted given condition and check outcomes. */
export function canAutoApproveDecision(
  hasConditions: boolean,
  allConditionsMet: boolean,
  checksPassed: boolean,
): boolean {
  return hasConditions && allConditionsMet && checksPassed;
}

/** Whether an approval gate applies to the transition `from → to`. */
export function gateAppliesToTransition(
  requiredFor: string[],
  onApprovalStatusTransition: string,
  from: string,
  to: string,
): boolean {
  if (requiredFor.length > 0) {
    const shortOp = from + '_to_' + to;
    const fullOp = 'status_' + from + '_to_' + to;
    return requiredFor.some((operation) => operation === shortOp || operation === fullOp);
  }
  return onApprovalStatusTransition === to && to !== '';
}

/** Whether the latest review satisfies a blocking approval gate. */
export function isBlockingGateReviewValid(
  reviewStatus: string,
  checksPassed: boolean,
  gateApproverRole: string,
  reviewApproverRole: string,
  resolvedByRole: string,
  autoApproveAllowed: boolean,
): boolean {
  if (reviewStatus !== 'approved') {
    return false;
  }
  if (!checksPassed) {
    return false;
  }
  if (gateApproverRole !== '' && reviewApproverRole !== gateApproverRole) {
    return false;
  }
  return resolvedByRole === 'human' || autoApproveAllowed;
}

/** Whether human approval is required under autonomy policy for a transition. */
export function isHumanApprovalRequired(
  hasLevel: boolean,
  hasConditions: boolean,
  hasConditionalResult: boolean,
  conditionalResult: boolean,
  levelGate: boolean,
  defaultGate: boolean,
): boolean {
  if (hasLevel && hasConditions) {
    if (hasConditionalResult) {
      return conditionalResult;
    }
    return true;
  }
  if (hasLevel) {
    return levelGate;
  }
  return defaultGate;
}

/** Default gate type for human approval on a transition to `to`. */
export function humanApprovalGateType(to: string): string {
  if (to === 'implemented') {
    return 'implementation';
  }
  if (to === 'verified') {
    return 'verification';
  }
  return 'content';
}

/** Outcome action for `resolveReview` when attempting `on_approval_status_transition`. */
export function resolveReviewTransitionAction(
  hasTarget: boolean,
  transitionSucceeded: boolean,
  hasAllowedFromCurrent: boolean,
  hasGate: boolean,
  gateAppliesFromCurrent: boolean,
  hasPendingReason: boolean,
): string {
  if (!hasTarget) {
    return 'none';
  }
  if (transitionSucceeded) {
    return 'apply';
  }
  if (hasAllowedFromCurrent && hasGate && !gateAppliesFromCurrent) {
    return 'clear';
  }
  if (hasPendingReason) {
    return 'pending';
  }
  return 'error';
}
