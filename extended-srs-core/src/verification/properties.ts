// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { normalizeSrsForVerification } from './normalize';
import type { DerivedProperty } from './types';

/** Derive verifiable properties (INV, SAF, EVC, ASM, C, AC) from an aggregated or parsed SRS object. */
export function deriveVerificationProperties(srs: unknown): DerivedProperty[] {
  const normalized = normalizeSrsForVerification(srs);
  const out: DerivedProperty[] = [];

  for (const agg of normalized.aggregates) {
    for (const inv of agg.invariants) {
      out.push({
        id: inv.id,
        kind: 'invariant',
        source: 'domain-model.aggregates.invariants',
        description: inv.description,
        ...(inv.rule !== undefined ? { rule: inv.rule } : {}),
        aggregate: inv.aggregate,
      });
    }
  }

  for (const prop of normalized.systemProperties) {
    out.push({
      id: prop.id,
      kind: prop.kind,
      source: 'domain-model.system_properties',
      description: prop.description,
      aggregates: prop.aggregates,
      assumptions: prop.assumptions,
      req_id: prop.req_id,
    });
  }

  for (const c of normalized.constraints) {
    out.push({
      id: c.id,
      kind: c.kind,
      source: `constraints.${c.category}`,
      description: c.description,
    });
  }

  for (const ac of normalized.acceptanceCriteria) {
    out.push({
      id: ac.id,
      kind: 'acceptance_criteria',
      source: ac.source,
      description: ac.description,
    });
  }

  return out;
}

/** Collect all known SRS identifiers for referential integrity checks. */
export function collectKnownSrsIds(srs: unknown): Set<string> {
  return normalizeSrsForVerification(srs).knownIds;
}
