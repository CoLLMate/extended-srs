// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  approvalTargetState,
  canAutoApproveDecision,
  gateAppliesToTransition,
  humanApprovalGateType,
  isBlockingGateReviewValid,
  isHumanApprovalRequired,
  isTerminalLifecycleState,
  lifecycleEdge,
  rejectionTargetState,
  requiredChecksSatisfied,
  resolveReviewTransitionAction,
} from '../src/rules/kernel';

describe('rules pure kernels', () => {
  it('evaluates lifecycle edges and terminal states', () => {
    expect(lifecycleEdge('draft', 'approved')).toBe(true);
    expect(lifecycleEdge('implemented', 'verified')).toBe(true);
    expect(lifecycleEdge('verified', 'draft')).toBe(false);
    expect(lifecycleEdge('dropped', 'draft')).toBe(false);
    expect(isTerminalLifecycleState('verified')).toBe(true);
    expect(isTerminalLifecycleState('dropped')).toBe(true);
    expect(isTerminalLifecycleState('draft')).toBe(false);
  });

  it('computes approval and rejection target states', () => {
    expect(approvalTargetState('draft')).toBe('approved');
    expect(approvalTargetState('tentative')).toBe('approved');
    expect(approvalTargetState('in_progress')).toBe('in_review');
    expect(approvalTargetState('in_review')).toBe('implemented');
    expect(approvalTargetState('implemented')).toBe('verified');
    expect(approvalTargetState('blocked')).toBe('in_progress');
    expect(approvalTargetState('rejected')).toBe('draft');
    expect(approvalTargetState('verified')).toBe('verified');
    expect(rejectionTargetState('rejected')).toBe('draft');
    expect(rejectionTargetState('draft')).toBe('rejected');
  });

  it('evaluates workflow checks, auto-approval, and gate matching', () => {
    expect(requiredChecksSatisfied(['a', 'b'], ['b', 'a', 'c'])).toBe(true);
    expect(requiredChecksSatisfied(['a', 'b'], ['a'])).toBe(false);
    expect(canAutoApproveDecision(true, true, true)).toBe(true);
    expect(canAutoApproveDecision(false, true, true)).toBe(false);
    expect(gateAppliesToTransition(['draft_to_approved'], '', 'draft', 'approved')).toBe(true);
    expect(gateAppliesToTransition(['status_draft_to_approved'], '', 'draft', 'approved')).toBe(
      true,
    );
    expect(gateAppliesToTransition(['draft_to_tentative'], '', 'draft', 'approved')).toBe(false);
    expect(gateAppliesToTransition([], 'approved', 'tentative', 'approved')).toBe(true);
    expect(gateAppliesToTransition([], '', 'tentative', '')).toBe(false);
  });

  it('evaluates blocking gate validity, human approval policy, and review transition actions', () => {
    expect(isBlockingGateReviewValid('approved', true, 'lead', 'lead', 'human', false)).toBe(true);
    expect(isBlockingGateReviewValid('pending', true, 'lead', 'lead', 'human', false)).toBe(false);
    expect(isBlockingGateReviewValid('approved', false, 'lead', 'lead', 'human', false)).toBe(
      false,
    );
    expect(isBlockingGateReviewValid('approved', true, 'lead', 'dev', 'human', false)).toBe(false);
    expect(isBlockingGateReviewValid('approved', true, '', '', 'agent', true)).toBe(true);

    expect(isHumanApprovalRequired(true, true, true, false, true, true)).toBe(false);
    expect(isHumanApprovalRequired(true, true, false, false, false, false)).toBe(true);
    expect(isHumanApprovalRequired(true, false, false, false, true, false)).toBe(true);
    expect(isHumanApprovalRequired(false, false, false, false, false, true)).toBe(true);

    expect(humanApprovalGateType('implemented')).toBe('implementation');
    expect(humanApprovalGateType('verified')).toBe('verification');
    expect(humanApprovalGateType('approved')).toBe('content');

    expect(resolveReviewTransitionAction(false, false, false, false, false, false)).toBe('none');
    expect(resolveReviewTransitionAction(true, true, false, false, false, false)).toBe('apply');
    expect(resolveReviewTransitionAction(true, false, true, true, false, false)).toBe('clear');
    expect(resolveReviewTransitionAction(true, false, false, true, true, true)).toBe('pending');
    expect(resolveReviewTransitionAction(true, false, false, true, true, false)).toBe('error');
  });
});
