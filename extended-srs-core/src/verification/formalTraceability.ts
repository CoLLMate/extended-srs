// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { findFormalDefinition } from './formalModelScanner';
import { scanFormalModels } from './formalModels';
import { collectFallbackElementDescriptions } from './formalSrsRefChecks';
import type {
  DerivedProperty,
  FormalModelMappingAs,
  FormalTraceabilityItem,
  FormalTraceabilityResult,
  FormalTraceabilitySrsSide,
  FormalTraceabilityStatus,
  FormalTraceabilitySummary,
  NormalizedAcceptanceCriterion,
  VerificationEvaluationResult,
} from './types';

const FORMAL_CONTROL_LANES = new Set<string>([
  'model-check',
  'model_check',
  'lean-spec',
  'quint',
  'tlaplus',
]);

function buildSrsSide(
  id: string,
  prop: DerivedProperty | undefined,
  ac: NormalizedAcceptanceCriterion | undefined,
  fallback: { description: string; source: string } | undefined,
  extra: { as?: FormalModelMappingAs; partial: boolean; note?: string },
): FormalTraceabilitySrsSide {
  let baseInfo: Partial<FormalTraceabilitySrsSide> = {};
  if (prop) {
    baseInfo = { kind: prop.kind, source: prop.source, description: prop.description };
  } else if (fallback) {
    baseInfo = { source: fallback.source, description: fallback.description };
  }
  return {
    id,
    ...baseInfo,
    ...(prop?.rule !== undefined ? { rule: prop.rule } : {}),
    ...(prop?.aggregate ? { aggregate: prop.aggregate } : {}),
    ...(prop?.aggregates ? { aggregates: prop.aggregates } : {}),
    ...(prop?.assumptions ? { assumptions: prop.assumptions } : {}),
    ...(prop?.req_id ? { req_id: prop.req_id } : {}),
    ...(ac
      ? {
          uc_id: ac.ucId,
          scenario: ac.scenario,
          ...(ac.givenSteps.length > 0 ? { given_steps: ac.givenSteps } : {}),
          ...(ac.whenSteps.length > 0 ? { when_steps: ac.whenSteps } : {}),
          ...(ac.thenSteps.length > 0 ? { then_steps: ac.thenSteps } : {}),
        }
      : {}),
    ...(extra.as ? { as: extra.as } : {}),
    partial: extra.partial,
    ...(extra.note ? { note: extra.note } : {}),
  };
}

export interface InspectFormalTraceabilityOptions {
  modelId?: string;
  ref?: string;
  file?: string;
  evaluation?: VerificationEvaluationResult;
}

function buildReviewChecklist(params: {
  status: FormalTraceabilityStatus;
  ref: string;
  definition?: string;
  isPartial: boolean;
  hasAssumptions: boolean;
  hasNegativeControl?: boolean;
}): string[] {
  const checklist: string[] = [
    '自然言語の要件本文に含まれる全条件・境界条件・例外条件が形式モデルの式に反映されているか 1 つずつ確認する',
  ];
  if (params.isPartial) {
    checklist.push(
      'partial: true 指定あり — 省略・抽象化した条件と理由が note に明記されているか確認する',
    );
  } else {
    checklist.push(
      '一部条件のみ形式化している場合は、式を補強するか partial: true と note を明示する',
    );
  }
  if (params.hasAssumptions) {
    checklist.push(
      '関連仮定（assumptions）が形式モデルのガード条件または前提定義に反映されているか確認する',
    );
  }
  if (params.hasNegativeControl === false) {
    checklist.push(
      'この性質に対する合格済み否定対照（control: true）が未確認 — 壊したモデルで反例が出ることを確認する',
    );
  }
  if (params.status === 'missing_srs_ref' && params.definition) {
    checklist.push(
      `定義 "${params.definition}" の直前に "// @srs-ref ${params.ref}: <要約>" コメントを追加する`,
    );
  } else if (params.status === 'srs_ref_mismatch' && params.definition) {
    checklist.push(`定義 "${params.definition}" の @srs-ref が "${params.ref}" を指すよう修正する`);
  } else if (params.status === 'definition_not_found' && params.definition) {
    checklist.push(
      `formalizes[].definition ("${params.definition}") が対象ファイルに存在するか確認する`,
    );
  } else if (params.status === 'undeclared_in_srs') {
    checklist.push(
      `SRS 側の formalizes[] に "${params.ref}" を登録するか、不要な @srs-ref コメントを削除する`,
    );
  } else if (params.status === 'unknown_srs_id') {
    checklist.push(
      `SRS に存在しない ID "${params.ref}" を指しているため、正しい SRS ID へ修正するかコメントを削除する`,
    );
  }
  return checklist;
}

function createEmptySummary(): FormalTraceabilitySummary {
  return {
    total: 0,
    matched: 0,
    missing_srs_ref: 0,
    srs_ref_mismatch: 0,
    definition_not_found: 0,
    file_unloaded: 0,
    undeclared_in_srs: 0,
    unknown_srs_id: 0,
    partial_count: 0,
  };
}

/**
 * Inspect 1-to-1 traceability between SRS requirements and formal model definitions (.qnt / .tla),
 * including bidirectional @srs-ref status, code snippets, and review hints.
 */
export function inspectFormalTraceability(
  srs: unknown,
  fileContents?: Record<string, string>,
  options?: InspectFormalTraceabilityOptions,
): FormalTraceabilityResult {
  const { analysis, models, normalized, derivedProps } = scanFormalModels(srs, fileContents);
  const propById = new Map<string, DerivedProperty>();
  for (const prop of derivedProps) {
    propById.set(prop.id, prop);
  }
  const acById = new Map<string, NormalizedAcceptanceCriterion>();
  for (const ac of normalized.acceptanceCriteria) {
    acById.set(ac.id, ac);
  }
  const fallbackById = collectFallbackElementDescriptions(srs);

  const passedControlLanesByRef = options?.evaluation ? new Map<string, Set<string>>() : undefined;
  if (options?.evaluation && passedControlLanesByRef) {
    for (const c of options.evaluation.controls) {
      if (c.status !== 'passed') {
        continue;
      }
      let lanes = passedControlLanesByRef.get(c.ref);
      if (!lanes) {
        lanes = new Set<string>();
        passedControlLanesByRef.set(c.ref, lanes);
      }
      lanes.add(c.lane);
    }
  }

  const items: FormalTraceabilityItem[] = [];

  for (const model of models) {
    if (options?.modelId && model.id !== options.modelId) {
      continue;
    }

    for (const link of [...model.mappings, ...model.issues]) {
      const { status, file, ref, definition } = link;
      if (options?.file && file !== options.file) {
        continue;
      }
      if (options?.ref && ref !== options.ref) {
        continue;
      }

      const mapping = 'as' in link ? link : undefined;
      const annotation = 'content' in link ? link : undefined;
      const foundDef =
        annotation && definition
          ? findFormalDefinition('quint', annotation.content, definition)
          : mapping?.def;
      const line = foundDef?.line ?? annotation?.line;
      const prop = propById.get(ref);
      const ac = acById.get(ref);
      const isPartial = mapping?.partial === true;
      const assumptions = prop?.assumptions ?? [];
      const controlLanes = passedControlLanesByRef
        ? Array.from(passedControlLanesByRef.get(ref) ?? [])
        : undefined;
      const hasNegativeControl = controlLanes
        ? controlLanes.some((lane) => FORMAL_CONTROL_LANES.has(lane))
        : undefined;

      items.push({
        status,
        srs: buildSrsSide(ref, prop, ac, fallbackById.get(ref), {
          as: mapping?.as,
          partial: isPartial,
          note: mapping?.note,
        }),
        formal: {
          model_id: model.id,
          language: model.language,
          ...(file ? { file } : {}),
          ...(definition ? { definition } : {}),
          ...(line ? { line } : {}),
          ...(foundDef
            ? {
                end_line: foundDef.end_line,
                kind: foundDef.kind,
                snippet: foundDef.snippet,
              }
            : {}),
          srs_refs: annotation
            ? [{ ref, summary: annotation.summary, line: annotation.line }]
            : (foundDef?.srs_refs ?? []),
        },
        review_hints: {
          is_partial: isPartial,
          ...(mapping?.note ? { partial_note: mapping.note } : {}),
          has_assumptions: assumptions.length > 0,
          assumptions,
          ...(hasNegativeControl !== undefined
            ? { has_negative_control: hasNegativeControl, negative_control_lanes: controlLanes }
            : {}),
          checklist: buildReviewChecklist({
            status,
            ref,
            definition,
            isPartial,
            hasAssumptions: assumptions.length > 0,
            hasNegativeControl,
          }),
        },
      });
    }
  }

  const summary = createEmptySummary();
  for (const item of items) {
    summary.total += 1;
    summary[item.status] += 1;
    if (item.srs.partial) {
      summary.partial_count += 1;
    }
  }

  return {
    items,
    summary,
    diagnostics: analysis.diagnostics,
    files_loaded: analysis.files_loaded,
    files_unloaded: analysis.files_unloaded,
  };
}
