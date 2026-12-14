// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { hasOwn } from '../safeKeys';
import type {
  FormalModelDefinition,
  NormalizedAcceptanceCriterion,
  NormalizedAggregate,
  NormalizedAggregateInvariant,
  NormalizedConstraint,
  NormalizedSrsForVerification,
  NormalizedSystemProperty,
  NormalizedUseCase,
  VerificationPolicy,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => asNonEmptyString(item))
    .filter((item): item is string => item !== undefined);
}

function asNonEmptyStringArray(value: unknown): string[] | undefined {
  const items = asStringList(value);
  return items.length > 0 ? items : undefined;
}

function getSection(
  srs: unknown,
  kebabKey: string,
  snakeKey: string,
): Record<string, unknown> | undefined {
  if (!isRecord(srs)) {
    return undefined;
  }
  if (hasOwn(srs, kebabKey) && isRecord(srs[kebabKey])) {
    return srs[kebabKey];
  }
  if (hasOwn(srs, snakeKey) && isRecord(srs[snakeKey])) {
    return srs[snakeKey];
  }
  return undefined;
}

/**
 * Collect items from a section field supporting both standard arrays (`field: [...]`)
 * and indexed split-block keys produced by `parseExtendedSRS` (`field[0]`, `field[1]`, ...).
 */
function collectArrayOrIndexed(section: Record<string, unknown>, baseKey: string): unknown[] {
  const result: unknown[] = [];
  if (hasOwn(section, baseKey) && Array.isArray(section[baseKey])) {
    result.push(...section[baseKey]);
  }
  const prefix = `${baseKey}[`;
  const indexed: { idx: number; val: unknown }[] = [];
  for (const key of Object.keys(section)) {
    if (!key.startsWith(prefix) || !key.endsWith(']')) {
      continue;
    }
    const rawIdx = key.slice(prefix.length, -1);
    if (!/^\d+$/.test(rawIdx)) {
      continue;
    }
    indexed.push({ idx: Number(rawIdx), val: section[key] });
  }
  indexed.sort((a, b) => a.idx - b.idx);
  for (const entry of indexed) {
    result.push(entry.val);
  }
  return result;
}

function extractInvariantIdFromText(text: string): { id: string; description: string } | undefined {
  const match = /^([A-Z][A-Z0-9_-]*-\d+)\s*[:：-]\s*(.+)$/.exec(text.trim());
  if (!match) {
    return undefined;
  }
  return { id: match[1], description: match[2].trim() };
}

function normalizeAggregate(
  agg: Record<string, unknown>,
  boundedContext?: string,
): NormalizedAggregate {
  const id = asNonEmptyString(agg.aggregate_id) ?? asNonEmptyString(agg.id);
  const name = asNonEmptyString(agg.name) ?? id;
  const invariants: NormalizedAggregateInvariant[] = [];
  const rawInvariants = Array.isArray(agg.invariants) ? agg.invariants : [];

  for (const inv of rawInvariants) {
    if (typeof inv === 'string') {
      const parsed = extractInvariantIdFromText(inv);
      if (parsed) {
        invariants.push({
          id: parsed.id,
          description: parsed.description,
          aggregate: name,
        });
      }
      continue;
    }
    if (!isRecord(inv)) {
      continue;
    }
    const invId = asNonEmptyString(inv.id) ?? asNonEmptyString(inv.inv_id);
    if (!invId) {
      continue;
    }
    const description =
      typeof inv.description === 'string'
        ? inv.description
        : (asNonEmptyString(inv.rule) ?? asNonEmptyString(inv.name) ?? '');
    invariants.push({
      id: invId,
      description,
      ...(typeof inv.rule === 'string' ? { rule: inv.rule } : {}),
      aggregate: name,
    });
  }

  return {
    id,
    name,
    boundedContext,
    invariants,
    raw: agg,
  };
}

function normalizeAggregates(domainModel: Record<string, unknown>): NormalizedAggregate[] {
  const result: NormalizedAggregate[] = [];
  for (const agg of collectArrayOrIndexed(domainModel, 'aggregates')) {
    if (isRecord(agg)) {
      result.push(normalizeAggregate(agg));
    }
  }
  for (const bc of collectArrayOrIndexed(domainModel, 'bounded_contexts')) {
    if (!isRecord(bc)) {
      continue;
    }
    const bcName = asNonEmptyString(bc.name) ?? asNonEmptyString(bc.id);
    for (const agg of collectArrayOrIndexed(bc, 'aggregates')) {
      if (isRecord(agg)) {
        result.push(normalizeAggregate(agg, bcName));
      }
    }
  }
  return result;
}

function normalizeSystemProperties(
  domainModel: Record<string, unknown>,
): NormalizedSystemProperty[] {
  const result: NormalizedSystemProperty[] = [];
  for (const prop of collectArrayOrIndexed(domainModel, 'system_properties')) {
    if (!isRecord(prop)) {
      continue;
    }
    const id = asNonEmptyString(prop.prop_id);
    const kind =
      prop.kind === 'safety' || prop.kind === 'eventual_consistency' ? prop.kind : undefined;
    if (!id || !kind) {
      continue;
    }
    result.push({
      id,
      kind,
      description: asNonEmptyString(prop.description) ?? '',
      aggregates: asNonEmptyStringArray(prop.aggregates),
      assumptions: asNonEmptyStringArray(prop.assumptions),
      req_id: asNonEmptyString(prop.req_id),
    });
  }
  return result;
}

function normalizeConstraints(constraints: Record<string, unknown>): NormalizedConstraint[] {
  const result: NormalizedConstraint[] = [];
  for (const category of ['technical', 'business', 'regulatory'] as const) {
    for (const item of collectArrayOrIndexed(constraints, category)) {
      if (!isRecord(item)) {
        continue;
      }
      const id = asNonEmptyString(item.id);
      if (!id) {
        continue;
      }
      result.push({
        id,
        category,
        kind: id.startsWith('ASM') ? 'assumption' : 'constraint',
        description: asNonEmptyString(item.description) ?? '',
      });
    }
  }
  return result;
}

function normalizeUseCaseList(
  rawItems: readonly unknown[],
  source: 'list' | 'use_cases',
  outUseCases: NormalizedUseCase[],
  outCriteria: NormalizedAcceptanceCriterion[],
): void {
  const acSource =
    source === 'list'
      ? 'use-cases.list.acceptance_criteria'
      : 'use-cases.use_cases.acceptance_criteria';

  for (const uc of rawItems) {
    if (!isRecord(uc)) {
      continue;
    }
    const ucId = asNonEmptyString(uc.uc_id) ?? asNonEmptyString(uc.id) ?? 'UC-UNKNOWN';
    const useCaseName = asNonEmptyString(uc.name) ?? ucId;
    const rawCriteria = Array.isArray(uc.acceptance_criteria) ? uc.acceptance_criteria : [];
    const criteria: NormalizedAcceptanceCriterion[] = [];

    for (const ac of rawCriteria) {
      if (!isRecord(ac)) {
        continue;
      }
      const id = asNonEmptyString(ac.id) ?? asNonEmptyString(ac.ac_id);
      if (!id) {
        continue;
      }
      const description =
        asNonEmptyString(ac.scenario) ??
        asNonEmptyString(ac.description) ??
        asNonEmptyString(ac.criteria) ??
        '';
      const normalizedAc: NormalizedAcceptanceCriterion = {
        id,
        ucId,
        useCaseName,
        source: acSource,
        scenario: description || id,
        description,
        givenSteps: asStringList(ac.given),
        whenSteps: asStringList(ac.when),
        thenSteps: asStringList(ac.then),
        flowPath: Array.isArray(ac.flow_path) ? asStringList(ac.flow_path) : undefined,
      };
      criteria.push(normalizedAc);
      outCriteria.push(normalizedAc);
    }

    outUseCases.push({
      id: ucId,
      name: useCaseName,
      source,
      acceptanceCriteria: criteria,
      raw: uc,
    });
  }
}

function addIdsFromItems(
  items: readonly unknown[],
  idFields: readonly string[],
  ids: Set<string>,
): void {
  for (const item of items) {
    if (!isRecord(item)) {
      continue;
    }
    for (const field of idFields) {
      const value = hasOwn(item, field) ? asNonEmptyString(item[field]) : undefined;
      if (value) {
        ids.add(value);
      }
    }
  }
}

function collectNormalizedKnownIds(
  aggregates: readonly NormalizedAggregate[],
  systemProperties: readonly NormalizedSystemProperty[],
  constraints: readonly NormalizedConstraint[],
  useCases: readonly NormalizedUseCase[],
  acceptanceCriteria: readonly NormalizedAcceptanceCriterion[],
  sections: {
    domainModel?: Record<string, unknown>;
    constraints?: Record<string, unknown>;
    fr?: Record<string, unknown>;
    nfr?: Record<string, unknown>;
  },
): Set<string> {
  const knownIds = new Set<string>();
  for (const agg of aggregates) {
    addIdsFromItems([agg.raw], ['aggregate_id', 'id', 'name'], knownIds);
    for (const inv of agg.invariants) {
      knownIds.add(inv.id);
    }
  }
  for (const prop of systemProperties) {
    knownIds.add(prop.id);
    if (prop.req_id) {
      knownIds.add(prop.req_id);
    }
  }
  for (const c of constraints) {
    knownIds.add(c.id);
  }
  for (const ac of acceptanceCriteria) {
    knownIds.add(ac.id);
  }
  for (const uc of useCases) {
    addIdsFromItems([uc.raw], ['id', 'uc_id'], knownIds);
  }
  if (sections.fr) {
    addIdsFromItems(collectArrayOrIndexed(sections.fr, 'requirements'), ['req_id', 'id'], knownIds);
    addIdsFromItems(
      collectArrayOrIndexed(sections.fr, 'functional_requirements'),
      ['req_id', 'id'],
      knownIds,
    );
  }
  if (sections.nfr) {
    for (const value of Object.values(sections.nfr)) {
      if (Array.isArray(value)) {
        addIdsFromItems(value, ['req_id', 'id', 'nfr_id'], knownIds);
      } else if (isRecord(value)) {
        addIdsFromItems([value], ['req_id', 'id', 'nfr_id'], knownIds);
      }
    }
  }
  if (sections.constraints) {
    addIdsFromItems(
      collectArrayOrIndexed(sections.constraints, 'external_dependencies'),
      ['service_id'],
      knownIds,
    );
  }
  if (sections.domainModel) {
    addIdsFromItems(
      collectArrayOrIndexed(sections.domainModel, 'domain_services'),
      ['service_id', 'id', 'name'],
      knownIds,
    );
  }
  return knownIds;
}

/**
 * Normalize an aggregated or `parseExtendedSRS` SRS object into a single typed view
 * for verification, property derivation, and external verification adapters.
 */
export function normalizeSrsForVerification(srs: unknown): NormalizedSrsForVerification {
  const domainModel = getSection(srs, 'domain-model', 'domain_model');
  const constraintsSection = getSection(srs, 'constraints', 'constraints');
  const useCasesSection = getSection(srs, 'use-cases', 'use_cases');
  const frSection = getSection(srs, 'functional-requirements', 'functional_requirements');
  const nfrSection = getSection(srs, 'non-functional-requirements', 'non_functional_requirements');
  const policySection = getSection(srs, 'verification-policy', 'verification_policy');
  const manifestSection = getSection(srs, 'manifest', 'manifest');

  const aggregates = domainModel ? normalizeAggregates(domainModel) : [];
  const systemProperties = domainModel ? normalizeSystemProperties(domainModel) : [];
  const constraints = constraintsSection ? normalizeConstraints(constraintsSection) : [];

  const useCases: NormalizedUseCase[] = [];
  const acceptanceCriteria: NormalizedAcceptanceCriterion[] = [];
  if (useCasesSection) {
    normalizeUseCaseList(
      collectArrayOrIndexed(useCasesSection, 'list'),
      'list',
      useCases,
      acceptanceCriteria,
    );
    normalizeUseCaseList(
      collectArrayOrIndexed(useCasesSection, 'use_cases'),
      'use_cases',
      useCases,
      acceptanceCriteria,
    );
  }

  const rawFormalModels = domainModel ? collectArrayOrIndexed(domainModel, 'formal_models') : [];
  const formalModels = rawFormalModels.filter(
    (m): m is FormalModelDefinition =>
      isRecord(m) && (m.language === 'quint' || m.language === 'tlaplus'),
  );

  const knownIds = collectNormalizedKnownIds(
    aggregates,
    systemProperties,
    constraints,
    useCases,
    acceptanceCriteria,
    {
      domainModel,
      constraints: constraintsSection,
      fr: frSection,
      nfr: nfrSection,
    },
  );

  return {
    aggregates,
    systemProperties,
    constraints,
    useCases,
    acceptanceCriteria,
    formalModels,
    rawFormalModels,
    verificationPolicy: policySection as VerificationPolicy | undefined,
    verificationEvidenceDir: manifestSection
      ? asNonEmptyString(manifestSection.verification_evidence_dir)
      : undefined,
    knownIds,
  };
}
