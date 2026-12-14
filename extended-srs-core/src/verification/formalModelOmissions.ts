// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { hasOwn } from '../safeKeys';

export const FORMAL_MODEL_LANES = new Set<string>(['model-check', 'lean-spec']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function getDomainModel(srs: unknown): Record<string, unknown> | undefined {
  if (!isRecord(srs)) {
    return undefined;
  }
  if (hasOwn(srs, 'domain-model') && isRecord(srs['domain-model'])) {
    return srs['domain-model'];
  }
  if (hasOwn(srs, 'domain_model') && isRecord(srs['domain_model'])) {
    return srs['domain_model'];
  }
  return undefined;
}

/**
 * Collect properties omitted with a non-empty reason in `domain-model.formal_models[].omits[]`
 * that are not formalized (full or partial) in any formal model.
 */
export function collectFormalModelOmissions(srs: unknown): Map<string, string> {
  const domainModel = getDomainModel(srs);
  const formalModels =
    domainModel && Array.isArray(domainModel.formal_models) ? domainModel.formal_models : [];
  const formalizedRefs = new Set<string>();
  const omitReasonsByRef = new Map<string, string[]>();

  for (const rawModel of formalModels) {
    if (!isRecord(rawModel)) {
      continue;
    }
    const rawFormalizes = Array.isArray(rawModel.formalizes) ? rawModel.formalizes : [];
    for (const entry of rawFormalizes) {
      if (!isRecord(entry)) {
        continue;
      }
      const ref = asNonEmptyString(entry.ref);
      if (ref) {
        formalizedRefs.add(ref);
      }
    }
    const rawOmits = Array.isArray(rawModel.omits) ? rawModel.omits : [];
    for (const omit of rawOmits) {
      if (!isRecord(omit)) {
        continue;
      }
      const ref = asNonEmptyString(omit.ref);
      const reason = asNonEmptyString(omit.reason);
      if (ref && reason) {
        let reasons = omitReasonsByRef.get(ref);
        if (!reasons) {
          reasons = [];
          omitReasonsByRef.set(ref, reasons);
        }
        reasons.push(reason);
      }
    }
  }

  const omissions = new Map<string, string>();
  for (const [ref, reasons] of omitReasonsByRef.entries()) {
    if (!formalizedRefs.has(ref) && reasons.length > 0) {
      omissions.set(ref, reasons.join('; '));
    }
  }
  return omissions;
}
