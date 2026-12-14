// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Pure, import-free decision kernels for extended-srs-core/src/verification/.
// Written in the TypeScript subset that leanfran translates to Lean 4.

/** Freshness status derived from recorded, missing, and mismatched artifact hash counts. */
export function evaluateFreshness(
  recordedCount: number,
  missingCount: number,
  mismatchCount: number,
): string {
  if (recordedCount <= 0) {
    return 'untracked';
  }
  if (missingCount > 0) {
    return 'missing';
  }
  if (mismatchCount > 0) {
    return 'mismatch';
  }
  return 'fresh';
}

/** Whether a freshness status represents stale evidence. */
export function isFreshnessStale(freshness: string): boolean {
  return freshness !== 'fresh';
}

/** Coverage cell status for a (property, lane) pair using non-control evidence. */
export function evaluateCellStatus(hasEvidence: boolean, result: string, isStale: boolean): string {
  if (!hasEvidence) {
    return 'missing';
  }
  if (result === 'not_applicable') {
    return 'not_applicable';
  }
  if (result === 'proved' || result === 'passed') {
    if (isStale) {
      return 'stale';
    }
    return 'verified';
  }
  return 'failed';
}

/** Whether a required lane cell constitutes an unverified gap. */
export function isLaneGap(cellStatus: string): boolean {
  return cellStatus !== 'verified' && cellStatus !== 'not_applicable';
}

/** Negative control (control: true) status: passes only when defect is caught ('failed') and fresh. */
export function evaluateControlStatus(result: string, isStale: boolean): string {
  if (result !== 'failed') {
    return 'failed';
  }
  if (isStale) {
    return 'stale';
  }
  return 'passed';
}

/** Formal model coverage status for a single property. */
export function evaluateFormalCoverage(
  hasFullFormalize: boolean,
  hasPartialFormalize: boolean,
  hasOmitWithReason: boolean,
): string {
  if (hasFullFormalize && hasOmitWithReason) {
    return 'contradictory';
  }
  if (hasFullFormalize) {
    return 'formalized';
  }
  if (hasPartialFormalize) {
    return 'partial';
  }
  if (hasOmitWithReason) {
    return 'omitted';
  }
  return 'uncovered';
}

/** Whether candidate (timestamp, index) supersedes current (timestamp, index). */
export function supersedesEvidence(
  candidateTs: number,
  candidateIdx: number,
  currentTs: number,
  currentIdx: number,
): boolean {
  if (candidateTs > currentTs) {
    return true;
  }
  return candidateTs === currentTs && candidateIdx > currentIdx;
}
