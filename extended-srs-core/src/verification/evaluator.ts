// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { hasOwn } from '../safeKeys';
import { collectFormalModelOmissions, FORMAL_MODEL_LANES } from './formalModelOmissions';
import {
  evaluateCellStatus,
  evaluateControlStatus,
  evaluateFreshness,
  isFreshnessStale,
  isLaneGap,
  supersedesEvidence,
} from './kernel';
import { normalizeSrsForVerification } from './normalize';
import { collectKnownSrsIds, deriveVerificationProperties } from './properties';
import type {
  CellStatus,
  ControlEvaluation,
  ControlStatus,
  CoverageCell,
  CoverageGap,
  FreshnessStatus,
  MissingNegativeControl,
  OutcomeFreshness,
  VerificationDiagnostic,
  VerificationEvaluationOptions,
  VerificationEvaluationResult,
  VerificationOutcome,
  VerificationOutcomeEntry,
  VerificationPolicy,
  VerificationResult,
  VerificationStrength,
} from './types';
import { validateVerificationOutcome, validateVerificationPolicy } from './validators';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseTimestamp(ranAt: string): number {
  const ms = Date.parse(ranAt);
  return Number.isNaN(ms) ? 0 : ms;
}

function getVerificationPolicyFromSrs(srs: unknown): VerificationPolicy | undefined {
  return normalizeSrsForVerification(srs).verificationPolicy;
}

/** Evaluate freshness (stale status) of a single VerificationOutcome against caller-provided currentHashes. */
export function evaluateOutcomeFreshness(
  outcome: VerificationOutcome,
  index: number,
  currentHashes?: Record<string, string>,
): OutcomeFreshness {
  const entries = Object.entries(outcome.artifact_hashes ?? {});
  const missingPaths: string[] = [];
  const mismatchedPaths: string[] = [];

  for (const [artifactPath, recordedHash] of entries) {
    if (!currentHashes || !hasOwn(currentHashes, artifactPath)) {
      missingPaths.push(artifactPath);
    } else if (currentHashes[artifactPath] !== recordedHash) {
      mismatchedPaths.push(artifactPath);
    }
  }

  const status = evaluateFreshness(
    entries.length,
    missingPaths.length,
    mismatchedPaths.length,
  ) as FreshnessStatus;
  const stale = isFreshnessStale(status);

  return {
    index,
    lane: outcome.lane,
    target: outcome.target,
    channel: outcome.channel,
    ran_at: outcome.ran_at,
    status,
    stale,
    missing_paths: missingPaths,
    mismatched_paths: mismatchedPaths,
  };
}

interface SelectedEvidence {
  ts: number;
  idx: number;
  outcome: VerificationOutcome;
  entry: VerificationOutcomeEntry;
  stale: boolean;
}

interface TargetChannelSlot {
  target?: string;
  channel?: string;
}

function getRequiredE2ESlots(policy?: VerificationPolicy): TargetChannelSlot[] {
  if (!policy || !Array.isArray(policy.targets) || policy.targets.length === 0) {
    return [{}];
  }
  const slots: TargetChannelSlot[] = [];
  for (const t of policy.targets) {
    if (!isRecord(t) || typeof t.id !== 'string' || t.id.trim().length === 0) {
      continue;
    }
    const targetId = t.id.trim();
    const channels = Array.isArray(t.e2e_channels)
      ? t.e2e_channels.filter((ch): ch is string => typeof ch === 'string' && ch.trim().length > 0)
      : [];
    if (channels.length > 0) {
      for (const ch of channels) {
        slots.push({ target: targetId, channel: ch.trim() });
      }
    } else {
      slots.push({ target: targetId });
    }
  }
  return slots.length > 0 ? slots : [{}];
}

function slotKey(ref: string, lane: string, target?: string, channel?: string): string {
  return JSON.stringify([ref, lane, target, channel]);
}

function findMissingNegativeControls(
  cells: CoverageCell[],
  controls: ControlEvaluation[],
): MissingNegativeControl[] {
  const passedControls = new Set<string>();
  for (const control of controls) {
    if (control.status === 'passed') {
      passedControls.add(slotKey(control.ref, control.lane));
    }
  }

  const seen = new Set<string>();
  const missing: MissingNegativeControl[] = [];
  for (const cell of cells) {
    if (!cell.required || cell.status === 'not_applicable') {
      continue;
    }
    const key = slotKey(cell.ref, cell.lane);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (!passedControls.has(key)) {
      missing.push({
        ref: cell.ref,
        lane: cell.lane,
        status: cell.status,
      });
    }
  }
  return missing;
}

/**
 * Evaluate verification policy and machine-generated VerificationOutcome documents
 * against an aggregated SRS: validates schemas/references, computes freshness (stale),
 * coverage matrix (property x lane), required-lane gaps, and negative control status.
 */
export function evaluateVerification(
  srs: unknown,
  outcomes: readonly unknown[],
  options?: VerificationEvaluationOptions,
): VerificationEvaluationResult {
  const diagnostics: VerificationDiagnostic[] = [];
  const properties = deriveVerificationProperties(srs);
  const knownIds = collectKnownSrsIds(srs);
  const formalModelOmissions = collectFormalModelOmissions(srs);
  const policy = options?.policy ?? getVerificationPolicyFromSrs(srs);

  const declaredLanes = new Set<string>();
  const requiredLanesByKind = new Map<string, string[]>();
  if (policy) {
    diagnostics.push(...validateVerificationPolicy(policy));
    if (isRecord(policy.required_lanes)) {
      for (const [kind, lanes] of Object.entries(policy.required_lanes)) {
        if (Array.isArray(lanes)) {
          const validLanes = lanes.filter(
            (l): l is string => typeof l === 'string' && l.length > 0,
          );
          requiredLanesByKind.set(kind, validLanes);
          for (const lane of validLanes) {
            declaredLanes.add(lane);
          }
        }
      }
    }
  }

  const requiredE2ESlots = getRequiredE2ESlots(policy);
  const hasScopedE2ESlots = requiredE2ESlots.some(
    (s) => s.target !== undefined || s.channel !== undefined,
  );

  const freshnessList: OutcomeFreshness[] = [];
  const latestNormal = new Map<string, SelectedEvidence>();
  const latestNormalScoped = new Map<string, SelectedEvidence>();
  const latestControl = new Map<string, SelectedEvidence>();
  const observedLanesByRef = new Map<string, Set<string>>();

  for (let i = 0; i < outcomes.length; i += 1) {
    const raw = outcomes[i];
    const outcomeDiags = validateVerificationOutcome(raw, i);
    diagnostics.push(...outcomeDiags);
    if (outcomeDiags.some((d) => d.severity === 'error')) {
      continue;
    }

    const outcome = raw as VerificationOutcome;
    const freshness = evaluateOutcomeFreshness(outcome, i, options?.currentHashes);
    freshnessList.push(freshness);

    if (declaredLanes.size > 0 && !declaredLanes.has(outcome.lane)) {
      diagnostics.push({
        severity: 'warning',
        code: 'VERIFICATION_UNDEFINED_LANE',
        message: `Outcome[${i}] uses lane "${outcome.lane}" which is not declared in verification-policy.required_lanes`,
        path: `outcomes[${i}].lane`,
        lane: outcome.lane,
      });
    }

    const ts = parseTimestamp(outcome.ran_at);

    for (let j = 0; j < outcome.outcomes.length; j += 1) {
      const entry = outcome.outcomes[j];
      if (knownIds.size > 0 && !knownIds.has(entry.ref)) {
        diagnostics.push({
          severity: 'error',
          code: 'VERIFICATION_UNKNOWN_REF',
          message: `Outcome[${i}].outcomes[${j}] references unknown SRS ID "${entry.ref}"`,
          path: `outcomes[${i}].outcomes[${j}].ref`,
          ref: entry.ref,
          lane: outcome.lane,
        });
      }

      if (entry.control === true) {
        const key = slotKey(entry.ref, outcome.lane, outcome.target, outcome.channel);
        const existing = latestControl.get(key);
        if (!existing || supersedesEvidence(ts, i, existing.ts, existing.idx)) {
          latestControl.set(key, { ts, idx: i, outcome, entry, stale: freshness.stale });
        }
      } else {
        const laneKey = slotKey(entry.ref, outcome.lane);
        const existing = latestNormal.get(laneKey);
        if (!existing || supersedesEvidence(ts, i, existing.ts, existing.idx)) {
          latestNormal.set(laneKey, { ts, idx: i, outcome, entry, stale: freshness.stale });
        }
        const sKey = slotKey(entry.ref, outcome.lane, outcome.target, outcome.channel);
        const existingScoped = latestNormalScoped.get(sKey);
        if (!existingScoped || supersedesEvidence(ts, i, existingScoped.ts, existingScoped.idx)) {
          latestNormalScoped.set(sKey, { ts, idx: i, outcome, entry, stale: freshness.stale });
        }
        let laneSet = observedLanesByRef.get(entry.ref);
        if (!laneSet) {
          laneSet = new Set<string>();
          observedLanesByRef.set(entry.ref, laneSet);
        }
        laneSet.add(outcome.lane);
      }
    }
  }

  const cells: CoverageCell[] = [];
  const gaps: CoverageGap[] = [];

  for (const prop of properties) {
    const requiredLanes = requiredLanesByKind.get(prop.kind) ?? [];
    const requiredSet = new Set(requiredLanes);
    const allLanes = new Set<string>(requiredLanes);
    const observed = observedLanesByRef.get(prop.id);
    if (observed) {
      for (const lane of observed) {
        allLanes.add(lane);
      }
    }

    for (const lane of allLanes) {
      const required = requiredSet.has(lane);
      const slots: TargetChannelSlot[] =
        lane === 'e2e' && hasScopedE2ESlots ? requiredE2ESlots : [{}];

      for (const slot of slots) {
        const selected =
          slot.target !== undefined || slot.channel !== undefined
            ? latestNormalScoped.get(slotKey(prop.id, lane, slot.target, slot.channel))
            : latestNormal.get(slotKey(prop.id, lane));
        const hasEvidence = selected !== undefined;
        const result = selected?.entry.result;
        const isStale = selected?.stale ?? false;
        const omitReason =
          !hasEvidence && required && FORMAL_MODEL_LANES.has(lane)
            ? formalModelOmissions.get(prop.id)
            : undefined;
        const status = (
          omitReason !== undefined
            ? 'not_applicable'
            : evaluateCellStatus(hasEvidence, result ?? '', isStale)
        ) as CellStatus;
        const gap = required && isLaneGap(status);

        cells.push({
          ref: prop.id,
          kind: prop.kind,
          lane,
          required,
          status,
          gap,
          result: result as VerificationResult | undefined,
          strength: selected?.entry.strength as VerificationStrength | undefined,
          stale: isStale,
          ran_at: selected?.outcome.ran_at,
          target: slot.target ?? selected?.outcome.target,
          channel: slot.channel ?? selected?.outcome.channel,
          note: selected?.entry.note ?? omitReason,
        });

        if (gap) {
          let reason: 'missing' | 'stale' | 'failed' = 'failed';
          if (status === 'missing') {
            reason = 'missing';
          } else if (status === 'stale') {
            reason = 'stale';
          }
          gaps.push({
            ref: prop.id,
            kind: prop.kind,
            lane,
            ...(slot.target !== undefined ? { target: slot.target } : {}),
            ...(slot.channel !== undefined ? { channel: slot.channel } : {}),
            reason,
          });
        }
      }
    }
  }

  const controls: ControlEvaluation[] = Array.from(latestControl.values()).map((sel) => ({
    ref: sel.entry.ref,
    lane: sel.outcome.lane,
    target: sel.outcome.target,
    channel: sel.outcome.channel,
    result: sel.entry.result,
    stale: sel.stale,
    status: evaluateControlStatus(sel.entry.result, sel.stale) as ControlStatus,
    ran_at: sel.outcome.ran_at,
    note: sel.entry.note,
  }));

  const missingNegativeControls = findMissingNegativeControls(cells, controls);

  const requiredCells = cells.filter((c) => c.required);
  const summary = {
    total_properties: properties.length,
    total_required_cells: requiredCells.length,
    verified_cells: requiredCells.filter((c) => c.status === 'verified').length,
    not_applicable_cells: requiredCells.filter((c) => c.status === 'not_applicable').length,
    gap_count: gaps.length,
    stale_outcomes: freshnessList.filter((f) => f.stale).length,
    control_total: controls.length,
    control_passed: controls.filter((c) => c.status === 'passed').length,
    control_failed: controls.filter((c) => c.status === 'failed').length,
    control_stale: controls.filter((c) => c.status === 'stale').length,
    missing_negative_control_count: missingNegativeControls.length,
  };

  return {
    valid: !diagnostics.some((d) => d.severity === 'error'),
    diagnostics,
    properties,
    freshness: freshnessList,
    cells,
    gaps,
    controls,
    missing_negative_controls: missingNegativeControls,
    summary,
  };
}

export const VERIFICATION_AUTOMATED_CHECKS = Object.freeze([
  'verification_complete',
  'no_stale_evidence',
  'controls_passed',
] as const);

export type VerificationAutomatedCheck = (typeof VERIFICATION_AUTOMATED_CHECKS)[number];

/**
 * Derive boolean automated_checks values from a live VerificationEvaluationResult
 * for use with workflow approval gates.
 */
export function computeVerificationChecks(
  evaluation: VerificationEvaluationResult,
): Record<VerificationAutomatedCheck, boolean> {
  return {
    verification_complete:
      evaluation.gaps.length === 0 && evaluation.cells.every((cell) => cell.status !== 'failed'),
    no_stale_evidence: evaluation.freshness.every((entry) => !entry.stale),
    controls_passed:
      evaluation.controls.length > 0 &&
      evaluation.controls.every((control) => control.status === 'passed') &&
      evaluation.missing_negative_controls.length === 0,
  };
}
