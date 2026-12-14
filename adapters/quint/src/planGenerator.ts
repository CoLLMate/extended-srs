// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ModelCheckProfile } from 'extended-srs-core/verification';
import type { LoadedSrsProject, PlannedModel, PlannedProperty, QuintPlan } from './types.ts';

function addReverseEntry(map: Map<string, Set<string>>, key: string, ref: string): void {
  let set = map.get(key);
  if (!set) {
    set = new Set<string>();
    map.set(key, set);
  }
  set.add(ref);
}

function extractQuintExtension(ext: unknown): {
  main?: string;
  profile?: string;
} {
  if (!ext || typeof ext !== 'object') {
    return {};
  }
  const record = ext as Record<string, unknown>;
  return {
    ...(typeof record.main === 'string' && record.main.trim().length > 0
      ? { main: record.main.trim() }
      : {}),
    ...(typeof record.profile === 'string' && record.profile.trim().length > 0
      ? { profile: record.profile.trim() }
      : {}),
  };
}

/**
 * Derive a `QuintPlan` (including reverse map from Quint definition names to SRS IDs)
 * from a loaded Extended SRS project.
 */
export function deriveQuintPlan(project: LoadedSrsProject): QuintPlan {
  const profiles: ModelCheckProfile[] =
    project.policy?.model_check?.profiles && project.policy.model_check.profiles.length > 0
      ? project.policy.model_check.profiles
      : [{ name: 'default', bounds: {} }];

  const reverseMap = new Map<string, Set<string>>();
  const models: PlannedModel[] = [];

  for (const model of project.formalModels) {
    const files = model.files.map((f) => f.path);
    const defaultFile = files[0] ?? '';

    const invariants: PlannedProperty[] = [];
    const temporals: PlannedProperty[] = [];
    const assumptions: PlannedProperty[] = [];
    const structures: PlannedProperty[] = [];

    for (const mapping of model.formalizes ?? []) {
      if (!mapping.definition) {
        continue;
      }
      const prop: PlannedProperty = {
        ref: mapping.ref,
        as: mapping.as,
        definition: mapping.definition,
        file: mapping.file ?? defaultFile,
        ...(mapping.partial !== undefined ? { partial: mapping.partial } : {}),
        ...(mapping.note !== undefined ? { note: mapping.note } : {}),
      };

      addReverseEntry(reverseMap, mapping.definition, mapping.ref);
      addReverseEntry(reverseMap, `${model.id}::${mapping.definition}`, mapping.ref);

      switch (mapping.as) {
        case 'invariant':
          invariants.push(prop);
          break;
        case 'temporal':
          temporals.push(prop);
          break;
        case 'assumption':
          assumptions.push(prop);
          break;
        case 'structure':
          structures.push(prop);
          break;
      }
    }

    const quintExt = extractQuintExtension(model['x-quint']);
    models.push({
      id: model.id,
      ...(model.name ? { name: model.name } : {}),
      ...(quintExt.main ? { main: quintExt.main } : {}),
      ...(quintExt.profile ? { profile: quintExt.profile } : {}),
      files,
      invariants,
      temporals,
      assumptions,
      structures,
    });
  }

  const reverseObj: Record<string, string[]> = {};
  for (const [key, refs] of Array.from(reverseMap.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    reverseObj[key] = Array.from(refs).sort();
  }

  return {
    schema_version: '1.0',
    evidence_dir: project.evidenceDir,
    profiles,
    models,
    reverse_map: reverseObj,
  };
}

/** Look up SRS IDs corresponding to a Quint definition name (and optional model ID). */
export function lookupSrsRefs(plan: QuintPlan, definition: string, modelId?: string): string[] {
  if (modelId) {
    const scoped = plan.reverse_map[`${modelId}::${definition}`];
    if (scoped && scoped.length > 0) {
      return scoped;
    }
  }
  return plan.reverse_map[definition] ?? [];
}

/**
 * Generate a TLA+ `.cfg` equivalent configuration for a planned model and profile.
 */
export function generateTlaCfg(
  model: PlannedModel,
  profile: ModelCheckProfile,
  options?: { init?: string; next?: string },
): string {
  const lines: string[] = [
    `\\* Auto-generated from Extended SRS for model "${model.id}" (profile: "${profile.name}")`,
    `INIT ${options?.init ?? 'init'}`,
    `NEXT ${options?.next ?? 'step'}`,
  ];

  const boundEntries = Object.entries(profile.bounds ?? {});
  if (boundEntries.length > 0) {
    lines.push('');
    lines.push('CONSTANTS');
    for (const [key, val] of boundEntries) {
      lines.push(`  ${key} = ${String(val)}`);
    }
  }

  if (model.invariants.length > 0) {
    lines.push('');
    for (const inv of model.invariants) {
      lines.push(`\\* SRS: ${inv.ref}`);
      lines.push(`INVARIANT ${inv.definition}`);
    }
  }

  if (model.temporals.length > 0) {
    lines.push('');
    for (const temp of model.temporals) {
      lines.push(`\\* SRS: ${temp.ref}`);
      lines.push(`PROPERTY ${temp.definition}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

/** Generate TLA+ `.cfg` text for every (model, profile) pair in a plan. */
export function generateAllTlaCfgs(plan: QuintPlan): Record<string, string> {
  const cfgs: Record<string, string> = {};
  for (const model of plan.models) {
    for (const profile of plan.profiles) {
      const key = `${model.id}.${profile.name}.cfg`;
      cfgs[key] = generateTlaCfg(model, profile);
    }
  }
  return cfgs;
}
