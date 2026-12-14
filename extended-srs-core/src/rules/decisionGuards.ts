// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export function rejectionNeedsReason(decision: string, hasReason: boolean): boolean {
  return decision === 'rejected' && !hasReason;
}

export function transitionHasUnmetDependencies(to: string, unmet: number): boolean {
  return to === 'in_progress' && unmet > 0;
}

export function pendingReview(status: string): boolean {
  return status === 'pending';
}

export function reviewSubjectMatches(recorded: string, current: string): boolean {
  return recorded !== '' && recorded === current;
}

export function reviewMatchesGate(
  element: string,
  expectedElement: string,
  gate: string,
  expectedGate: string,
): boolean {
  return element === expectedElement && gate === expectedGate;
}

export function latestReviewId(ids: number[]): number {
  return ids.reduce((latest, id) => (id > latest ? id : latest), 0);
}

export function approvalMatchesSubmission(
  element: string,
  expectedElement: string,
  gate: string,
  expectedGate: string,
  recorded: string,
  current: string,
): boolean {
  return (
    reviewMatchesGate(element, expectedElement, gate, expectedGate) &&
    reviewSubjectMatches(recorded, current)
  );
}

export function workflowApproval(
  blockingGateFailed: boolean,
  humanRequired: boolean,
  hasHumanApproval: boolean,
): string {
  if (blockingGateFailed) {
    return 'gate';
  }
  if (humanRequired && !hasHumanApproval) {
    return 'human';
  }
  return 'allow';
}

export function dependencyIsUnmet(
  kind: string,
  internal: boolean,
  status: string,
  externalCompleted: boolean,
  interfaceAvailable: boolean,
): boolean {
  if (kind === 'soft') {
    return false;
  }
  if (kind === 'interface') {
    return !interfaceAvailable;
  }
  if (internal) {
    return status !== 'implemented' && status !== 'verified';
  }
  return !externalCompleted;
}

export function readyForWork(phase: string, workType: string, unmet: number): boolean {
  return phase !== '' && (workType === '' || phase === workType) && unmet === 0;
}
