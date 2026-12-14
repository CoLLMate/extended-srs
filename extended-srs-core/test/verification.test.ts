// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  analyzeFormalModels,
  checkDefinitionSrsRef,
  checkFileSrsRefAnnotations,
  collectKnownSrsIds,
  computeVerificationChecks,
  deriveVerificationProperties,
  evaluateCellStatus,
  evaluateControlStatus,
  evaluateFormalCoverage,
  evaluateFreshness,
  evaluateOutcomeFreshness,
  evaluateVerification,
  inspectFormalTraceability,
  isFreshnessStale,
  isLaneGap,
  supersedesEvidence,
  validateVerificationOutcome,
  validateVerificationPolicy,
  VERIFICATION_AUTOMATED_CHECKS,
  type VerificationDiagnostic,
  type VerificationOutcome,
} from '../src/verification';

const SAMPLE_SRS = {
  'domain-model': {
    aggregates: [
      {
        id: 'AGG-ORD',
        name: 'Order',
        invariants: [
          'INV-ORD-001: 確定済み注文の数量は1以上である',
          { id: 'INV-ORD-002', description: 'キャンセル済み注文に明細を追加できない' },
        ],
      },
    ],
    system_properties: [
      {
        prop_id: 'SAF-001',
        kind: 'safety',
        aggregates: ['Order', 'Payment'],
        description: '課金は確定した注文にだけ、高々1回行われる',
      },
      {
        prop_id: 'EVC-001',
        kind: 'eventual_consistency',
        aggregates: ['Order', 'Inventory', 'Payment'],
        assumptions: ['ASM-001'],
        description: '受け付けた注文はいずれ終端状態に至る',
      },
    ],
    formal_models: [
      {
        id: 'order-saga',
        language: 'quint',
        files: [{ path: 'quint/order_saga.qnt' }, { path: 'quint/types.qnt' }],
        formalizes: [
          { ref: 'SAF-001', as: 'invariant', definition: 'SAF_001', file: 'quint/order_saga.qnt' },
          { ref: 'EVC-001', as: 'temporal', definition: 'EVC_001', partial: true },
          { ref: 'ASM-001', as: 'assumption', definition: 'systemFairness' },
          { ref: 'C-001', as: 'structure', note: '1アクション1集約更新' },
        ],
        omits: [{ ref: 'INV-ORD-002', reason: '明細操作は単体テストとPBTで担保' }],
      },
    ],
  },
  constraints: {
    technical: [
      { id: 'C-001', description: '集約間は1トランザクションで同時更新しない' },
      { id: 'ASM-001', description: 'メッセージは再送により少なくとも1回届く' },
      'IDなしの文字列制約',
    ],
  },
  'use-cases': {
    use_cases: [
      {
        id: 'UC-001',
        acceptance_criteria: [
          { id: 'AC-UC001-01', description: '注文確定時に決済が1回実行される' },
        ],
      },
    ],
  },
  'verification-policy': {
    required_lanes: {
      invariant: ['model-check', 'pbt'],
      safety: ['model-check'],
      eventual_consistency: ['model-check'],
      acceptance_criteria: ['e2e'],
    },
    model_check: {
      profiles: [{ name: 'small', bounds: { orders: 1, skus: 1 } }],
    },
    targets: [{ id: 'app-ts', language: 'typescript', e2e_channels: ['ui', 'api'] }],
  },
};

function makeOutcome(overrides: Partial<VerificationOutcome> = {}): VerificationOutcome {
  return {
    schema_version: '1.0',
    lane: 'model-check',
    tool: { name: 'quint', version: '0.35.0' },
    execution_mode: 'rerun',
    ran_at: '2026-12-10T05:00:00Z',
    artifact_hashes: {
      'srs/srs.md': 'sha256:aaa',
      'quint/order_saga.qnt': 'sha256:bbb',
    },
    outcomes: [{ ref: 'SAF-001', result: 'proved', strength: 'exhaustive' }],
    ...overrides,
  };
}

describe('verification kernel', () => {
  it('evaluates freshness, cell status, control status, formal coverage, and superseding', () => {
    expect(evaluateFreshness(0, 0, 0)).toBe('untracked');
    expect(isFreshnessStale('untracked')).toBe(true);
    expect(evaluateFreshness(2, 1, 0)).toBe('missing');
    expect(evaluateFreshness(2, 0, 1)).toBe('mismatch');
    expect(evaluateFreshness(2, 0, 0)).toBe('fresh');
    expect(isFreshnessStale('fresh')).toBe(false);

    expect(evaluateCellStatus(false, 'passed', false)).toBe('missing');
    expect(isLaneGap('missing')).toBe(true);
    expect(evaluateCellStatus(true, 'not_applicable', true)).toBe('not_applicable');
    expect(isLaneGap('not_applicable')).toBe(false);
    expect(evaluateCellStatus(true, 'proved', false)).toBe('verified');
    expect(isLaneGap('verified')).toBe(false);
    expect(evaluateCellStatus(true, 'passed', true)).toBe('stale');
    expect(isLaneGap('stale')).toBe(true);
    expect(evaluateCellStatus(true, 'failed', false)).toBe('failed');
    expect(evaluateCellStatus(true, 'error', false)).toBe('failed');

    expect(evaluateControlStatus('failed', false)).toBe('passed');
    expect(evaluateControlStatus('failed', true)).toBe('stale');
    expect(evaluateControlStatus('passed', false)).toBe('failed');
    expect(evaluateControlStatus('error', false)).toBe('failed');
    expect(evaluateControlStatus('error', true)).toBe('failed');

    expect(evaluateFormalCoverage(true, false, false)).toBe('formalized');
    expect(evaluateFormalCoverage(false, true, false)).toBe('partial');
    expect(evaluateFormalCoverage(false, false, true)).toBe('omitted');
    expect(evaluateFormalCoverage(false, false, false)).toBe('uncovered');
    expect(evaluateFormalCoverage(true, false, true)).toBe('contradictory');

    expect(supersedesEvidence(20, 0, 10, 5)).toBe(true);
    expect(supersedesEvidence(10, 2, 10, 1)).toBe(true);
    expect(supersedesEvidence(10, 1, 10, 1)).toBe(false);
  });
});

describe('deriveVerificationProperties & collectKnownSrsIds', () => {
  it('preserves invariant text and rule verbatim and keeps the legacy description fallback', () => {
    const description = '  件数は許容範囲に収まる  ';
    const rule = '0 <= n and\n  n <= 10\n';
    const srs = {
      domain_model: {
        aggregates: [
          {
            invariants: [
              { inv_id: 'INV-001', description, rule },
              { id: 'INV-002', rule: 'n > 0' },
              'INV-003: Legacy text',
            ],
          },
        ],
      },
    };
    const [first, second, third] = deriveVerificationProperties(srs);
    expect(first).toMatchObject({ description, rule });
    expect(second).toMatchObject({ description: 'n > 0', rule: 'n > 0' });
    expect(third.description).toBe('Legacy text');
    expect(third).not.toHaveProperty('rule');
  });

  it('derives INV, SAF, EVC, ASM, C, and AC properties from SRS', () => {
    const props = deriveVerificationProperties(SAMPLE_SRS);
    expect(props.map((p) => [p.id, p.kind])).toEqual([
      ['INV-ORD-001', 'invariant'],
      ['INV-ORD-002', 'invariant'],
      ['SAF-001', 'safety'],
      ['EVC-001', 'eventual_consistency'],
      ['C-001', 'constraint'],
      ['ASM-001', 'assumption'],
      ['AC-UC001-01', 'acceptance_criteria'],
    ]);

    const ids = collectKnownSrsIds(SAMPLE_SRS);
    expect(ids.has('SAF-001')).toBe(true);
    expect(ids.has('UC-001')).toBe(true);
    expect(ids.has('AGG-ORD')).toBe(true);
  });
});

describe('analyzeFormalModels', () => {
  const ref = 'INV-ORD-001';
  const mapping = { ref, as: 'invariant', definition: 'available' };
  const model = {
    id: 'order',
    language: 'quint',
    files: [{ path: 'first.qnt' }, { path: 'second.qnt' }],
  };
  const files = {
    'second.qnt': 'module second {\n  // @srs-ref INV-ORD-001\n  val available = false\n}',
    'first.qnt': 'module first {\n  // @srs-ref INV-ORD-001\n  val available = true\n}',
  };

  it.each([
    { file: undefined, resolved: 'first.qnt', extra: 'second.qnt' },
    { file: 'second.qnt', resolved: 'second.qnt', extra: 'first.qnt' },
  ])(
    'checks a same-name annotation in $extra against the resolved file $resolved',
    ({ file, resolved, extra }) => {
      const srs = {
        'domain-model': {
          ...SAMPLE_SRS['domain-model'],
          formal_models: [{ ...model, formalizes: [{ ...mapping, file }] }],
        },
      };
      const validation = analyzeFormalModels(srs, files);
      expect(validation.diagnostics).toMatchObject([
        { code: 'FORMAL_MODEL_SRS_REF_UNDECLARED', ref, path: extra },
      ]);
      const trace = inspectFormalTraceability(srs, files);
      expect(trace.diagnostics).toEqual(validation.diagnostics);
      expect(trace.items.map((item) => [item.formal.file, item.status])).toEqual([
        [resolved, 'matched'],
        [extra, 'undeclared_in_srs'],
      ]);
      const filtered = inspectFormalTraceability(srs, files, { file: extra });
      expect(filtered.items).toEqual([trace.items[1]]);
    },
  );

  it('allows separate declarations in both files and warns when both resolve to one definition', () => {
    const formalizes = [mapping, { ...mapping, file: 'second.qnt' }];
    const srs = { 'domain-model': { formal_models: [{ ...model, formalizes }] } };
    const trace = inspectFormalTraceability(srs, files);
    expect(trace.diagnostics).toEqual([]);
    expect(trace.summary).toMatchObject({ total: 2, matched: 2, undeclared_in_srs: 0 });

    formalizes.push({ ...mapping, file: 'first.qnt' });
    expect(analyzeFormalModels(srs, files).diagnostics).toMatchObject([
      { code: 'FORMAL_MODEL_DUPLICATE_REF', ref },
    ]);
  });

  it('keeps the public definition and ID-set checks for direct callers', () => {
    const diagnostics: VerificationDiagnostic[] = [];
    const loaded = new Map(Object.entries(files));
    checkFileSrsRefAnnotations(loaded, new Set([ref]), new Set([ref]), model.id, diagnostics);
    expect(diagnostics).toEqual([]);
    checkDefinitionSrsRef(loaded, 'available', 'first.qnt', 'INV-ORD-002', model.id, diagnostics);
    expect(diagnostics).toMatchObject([
      { code: 'FORMAL_MODEL_SRS_REF_MISMATCH', ref: 'INV-ORD-002', path: 'first.qnt' },
    ]);
  });

  it('uses the same validated declarations for both directions of the comparison', () => {
    const srs = {
      'domain-model': {
        ...SAMPLE_SRS['domain-model'],
        formal_models: [
          {
            ...model,
            formalizes: [
              { ...mapping, ref: ` ${ref} `, definition: ' available ' },
              { ref, as: 'structure', file: 'second.qnt' },
            ],
          },
        ],
      },
    };
    const data = { ...files, 'second.qnt': 'module second {\n  // @srs-ref INV-ORD-001\n}' };
    const trace = inspectFormalTraceability(srs, data, { ref });
    expect(trace.summary).toMatchObject({ matched: 2, undeclared_in_srs: 1 });
    expect(trace.diagnostics).toMatchObject([
      { code: 'FORMAL_MODEL_SRS_REF_UNDECLARED', ref, path: 'second.qnt' },
    ]);
    expect(trace.diagnostics).toEqual(analyzeFormalModels(srs, data).diagnostics);
  });

  it('reports unloaded files when fileContents is omitted while still checking refs and coverage', () => {
    const res = analyzeFormalModels(SAMPLE_SRS);
    expect(res.valid).toBe(true);
    expect(res.files_loaded).toEqual([]);
    expect(res.files_unloaded).toEqual(['quint/order_saga.qnt', 'quint/types.qnt']);
    expect(res.diagnostics.some((d) => d.code === 'FORMAL_MODEL_FILE_UNLOADED')).toBe(true);

    const byRef = Object.fromEntries(res.coverage.map((c) => [c.ref, c.status]));
    expect(byRef['SAF-001']).toBe('formalized');
    expect(byRef['EVC-001']).toBe('partial');
    expect(byRef['INV-ORD-002']).toBe('omitted');
    expect(byRef['INV-ORD-001']).toBe('uncovered');
  });

  it('scans Quint file contents for module decls, imports, and definition names', () => {
    const res = analyzeFormalModels(SAMPLE_SRS, {
      'quint/order_saga.qnt': [
        'module order_saga {',
        '  import types.* from "./types"',
        '  // @srs-ref SAF-001: No double charge',
        '  val SAF_001 = true',
        '  // @srs-ref EVC-001: Order eventually settles',
        '  temporal EVC_001 = always(true)',
        '  // @srs-ref ASM-001: Fair scheduling',
        '  val systemFairness = true',
        '}',
      ].join('\n'),
      'quint/types.qnt': 'module types { type OrderId = str }',
    });
    expect(res.valid).toBe(true);
    expect(res.files_loaded).toEqual(['quint/order_saga.qnt', 'quint/types.qnt']);
    expect(res.diagnostics).toEqual([]);
  });

  it('reports bidirectional @srs-ref diagnostics (missing, mismatch, unknown ID, undeclared)', () => {
    const res = analyzeFormalModels(SAMPLE_SRS, {
      'quint/order_saga.qnt': [
        'module order_saga {',
        '  import types.* from "./types"',
        '  val SAF_001 = true',
        '  // @srs-ref INV-ORD-001: Wrong ID on EVC_001',
        '  temporal EVC_001 = always(true)',
        '  // @srs-ref ASM-001: Fair scheduling',
        '  val systemFairness = true',
        '  // @srs-ref NON-EXISTENT-999: Unknown SRS ID',
        '  val helper = true',
        '}',
      ].join('\n'),
      'quint/types.qnt': 'module types { type OrderId = str }',
    });
    expect(res.valid).toBe(true);
    const codes = res.diagnostics.map((d) => `${d.code}:${d.ref}`);
    expect(codes).toContain('FORMAL_MODEL_MISSING_SRS_REF:SAF-001');
    expect(codes).toContain('FORMAL_MODEL_SRS_REF_MISMATCH:EVC-001');
    expect(codes).toContain('FORMAL_MODEL_SRS_REF_UNDECLARED:INV-ORD-001');
    expect(codes).toContain('FORMAL_MODEL_SRS_REF_UNKNOWN_ID:NON-EXISTENT-999');
  });

  it('inspectFormalTraceability pairs SRS requirements with Quint definitions and review hints', () => {
    const trace = inspectFormalTraceability(SAMPLE_SRS, {
      'quint/order_saga.qnt': [
        'module order_saga {',
        '  import types.* from "./types"',
        '  // @srs-ref SAF-001: No double charge',
        '  val SAF_001 = true',
        '  temporal EVC_001 = always(true)',
        '  // @srs-ref ASM-001: Fair scheduling',
        '  val systemFairness = true',
        '  // @srs-ref INV-ORD-001: Undeclared in formalizes',
        '  val invOrd001 = true',
        '}',
      ].join('\n'),
      'quint/types.qnt': 'module types { type OrderId = str }',
    });
    expect(trace.summary.total).toBe(5);
    expect(trace.summary.matched).toBe(3);
    expect(trace.summary.missing_srs_ref).toBe(1);
    expect(trace.summary.undeclared_in_srs).toBe(1);
    expect(trace.summary.partial_count).toBe(1);

    const safItem = trace.items.find((i) => i.srs.id === 'SAF-001');
    expect(safItem?.status).toBe('matched');
    expect(safItem?.formal.file).toBe('quint/order_saga.qnt');
    expect(safItem?.formal.line).toBe(4);
    expect(safItem?.formal.snippet).toContain('val SAF_001 = true');
    expect(safItem?.formal.srs_refs[0]?.summary).toBe('No double charge');

    const filtered = inspectFormalTraceability(
      SAMPLE_SRS,
      {
        'quint/order_saga.qnt': [
          'module order_saga {',
          '  // @srs-ref SAF-001: No double charge',
          '  val SAF_001 = true',
          '}',
        ].join('\n'),
        'quint/types.qnt': 'module types { type OrderId = str }',
      },
      { ref: 'SAF-001' },
    );
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0].srs.id).toBe('SAF-001');
  });

  it('ignores /* ... */ block-commented definitions, guards draft models, includes AC steps, and filters control lanes', () => {
    const qntWithBlockComment = [
      'module order_saga {',
      '  /*',
      '   * // @srs-ref SAF-001: Retired definition',
      '   * val SAF_001 = true',
      '   */',
      '  val SAF_001 = false',
      '}',
    ].join('\n');

    const res = analyzeFormalModels(SAMPLE_SRS, {
      'quint/order_saga.qnt': qntWithBlockComment,
      'quint/types.qnt': 'module types {}',
    });
    expect(
      res.diagnostics.some((d) => d.code === 'FORMAL_MODEL_MISSING_SRS_REF' && d.ref === 'SAF-001'),
    ).toBe(true);

    const draftSrs = {
      'domain-model': {
        formal_models: [{ id: 'draft', language: 'quint' }],
      },
    };
    const draftTrace = inspectFormalTraceability(draftSrs, {});
    expect(draftTrace.items).toEqual([]);
    expect(draftTrace.diagnostics.some((d) => d.code === 'FORMAL_MODEL_NO_FILES')).toBe(true);

    const acSrs = {
      'use-cases': {
        list: [
          {
            uc_id: 'UC-001',
            name: 'Order',
            acceptance_criteria: [
              {
                id: 'AC-UC001-01',
                scenario: 'Reject invalid orders',
                given: ['User is authenticated'],
                when: ['Invalid order is submitted'],
                then: ['No charge is created'],
              },
            ],
          },
        ],
      },
      'domain-model': {
        formal_models: [
          {
            id: 'm1',
            language: 'quint',
            files: [{ path: 'm.qnt' }],
            formalizes: [{ ref: 'AC-UC001-01', as: 'invariant', definition: 'invAc' }],
          },
        ],
      },
    };
    const evalWithPbtControl = evaluateVerification(
      {
        ...acSrs,
        'verification-policy': { required_lanes: { acceptance_criteria: ['model_check', 'pbt'] } },
      },
      [
        {
          schema_version: '1.0',
          lane: 'pbt',
          tool: { name: 'fast-check' },
          execution_mode: 'rerun',
          ran_at: '2026-12-11T00:00:00Z',
          artifact_hashes: { 'srs.md': 'sha256:abc' },
          outcomes: [{ ref: 'AC-UC001-01', result: 'failed', strength: 'sampling', control: true }],
        },
      ],
      { currentHashes: { 'srs.md': 'sha256:abc' } },
    );
    const acTrace = inspectFormalTraceability(
      acSrs,
      {
        'm.qnt':
          'module m {\n  // @srs-ref AC-UC001-01: Reject invalid orders\n  val invAc = true\n}',
      },
      { evaluation: evalWithPbtControl },
    );
    expect(acTrace.items[0].srs.given_steps).toEqual(['User is authenticated']);
    expect(acTrace.items[0].srs.then_steps).toEqual(['No charge is created']);
    expect(acTrace.items[0].review_hints.has_negative_control).toBe(false);
    expect(acTrace.items[0].review_hints.negative_control_lanes).toEqual(['pbt']);
  });

  it('detects missing files, missing definitions, unknown refs, and full-formalize + omit contradictions', () => {
    const brokenSrs = {
      ...SAMPLE_SRS,
      'domain-model': {
        ...SAMPLE_SRS['domain-model'],
        formal_models: [
          {
            id: 'broken',
            language: 'tlaplus',
            files: [{ path: 'tla/Spec.tla' }],
            formalizes: [
              { ref: 'SAF-001', as: 'invariant', definition: 'MissingDef' },
              { ref: 'UNKNOWN-999', as: 'invariant', definition: 'Foo' },
            ],
            omits: [{ ref: 'SAF-001', reason: 'contradicts full formalization' }],
          },
        ],
      },
    };

    const res = analyzeFormalModels(brokenSrs, {
      'tla/Spec.tla': '---- MODULE Spec ----\nEXTENDS Naturals, LocalHelper\nOther == TRUE\n====',
    });
    expect(res.valid).toBe(false);
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has('FORMAL_MODEL_UNKNOWN_REF')).toBe(true);
    expect(codes.has('FORMAL_MODEL_CONTRADICTION')).toBe(true);
    expect(codes.has('FORMAL_MODEL_DEFINITION_NOT_FOUND')).toBe(true);
    expect(codes.has('FORMAL_MODEL_UNRESOLVED_IMPORT')).toBe(true);
    expect(res.coverage.find((c) => c.ref === 'SAF-001')?.status).toBe('contradictory');
  });
});

describe('evaluateVerification', () => {
  it('validates policy and outcomes, computes freshness, coverage, gaps, latest selection, and controls', () => {
    const currentHashes = {
      'srs/srs.md': 'sha256:aaa',
      'quint/order_saga.qnt': 'sha256:bbb',
    };

    const olderFailed = makeOutcome({
      ran_at: '2026-12-10T04:00:00Z',
      outcomes: [{ ref: 'SAF-001', result: 'failed', strength: 'bounded' }],
    });
    const newerPassed = makeOutcome({
      ran_at: '2026-12-10T05:00:00Z',
      outcomes: [
        { ref: 'SAF-001', result: 'proved', strength: 'exhaustive' },
        { ref: 'EVC-001', result: 'not_applicable', strength: 'check' },
        { ref: 'SAF-001', result: 'failed', strength: 'bounded', control: true },
      ],
    });
    const stalePbt = makeOutcome({
      lane: 'pbt',
      ran_at: '2026-12-10T05:00:00Z',
      artifact_hashes: { 'srs/srs.md': 'sha256:OLD' },
      outcomes: [{ ref: 'INV-ORD-001', result: 'passed', strength: 'sampling' }],
    });

    const result = evaluateVerification(SAMPLE_SRS, [olderFailed, newerPassed, stalePbt], {
      currentHashes,
    });

    expect(result.valid).toBe(true);
    expect(result.freshness[1].status).toBe('fresh');
    expect(result.freshness[2].status).toBe('mismatch');
    expect(result.freshness[2].stale).toBe(true);

    const safCell = result.cells.find((c) => c.ref === 'SAF-001' && c.lane === 'model-check');
    expect(safCell?.status).toBe('verified');
    expect(safCell?.gap).toBe(false);

    const evcCell = result.cells.find((c) => c.ref === 'EVC-001' && c.lane === 'model-check');
    expect(evcCell?.status).toBe('not_applicable');
    expect(evcCell?.gap).toBe(false);

    const invPbtCell = result.cells.find((c) => c.ref === 'INV-ORD-001' && c.lane === 'pbt');
    expect(invPbtCell?.status).toBe('stale');
    expect(invPbtCell?.gap).toBe(true);

    expect(result.controls).toHaveLength(1);
    expect(result.controls[0].status).toBe('passed');
    expect(result.summary.control_passed).toBe(1);
    expect(result.summary.stale_outcomes).toBe(1);
  });

  it('reports invalid policy, invalid outcome, undefined lane, and unknown ref', () => {
    expect(validateVerificationPolicy(null).length).toBeGreaterThan(0);
    expect(validateVerificationOutcome({ lane: '' }).length).toBeGreaterThan(0);

    const outcome = makeOutcome({
      lane: 'unlisted-lane',
      outcomes: [{ ref: 'NO-SUCH-REF', result: 'passed', strength: 'check' }],
    });
    const res = evaluateVerification(SAMPLE_SRS, [outcome], {
      currentHashes: { 'srs/srs.md': 'sha256:aaa', 'quint/order_saga.qnt': 'sha256:bbb' },
    });
    expect(res.valid).toBe(false);
    expect(res.diagnostics.some((d) => d.code === 'VERIFICATION_UNDEFINED_LANE')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'VERIFICATION_UNKNOWN_REF')).toBe(true);
  });

  it('evaluates single outcome freshness for missing and untracked hashes', () => {
    const missing = evaluateOutcomeFreshness(makeOutcome(), 0, { 'srs/srs.md': 'sha256:aaa' });
    expect(missing.status).toBe('missing');
    expect(missing.missing_paths).toEqual(['quint/order_saga.qnt']);

    const untracked = evaluateOutcomeFreshness(makeOutcome({ artifact_hashes: {} }), 0, {});
    expect(untracked.status).toBe('untracked');
    expect(untracked.stale).toBe(true);
  });

  it('keeps evidence for distinct target and channel pairs in separate cells', () => {
    const srs = {
      ...SAMPLE_SRS,
      'verification-policy': {
        required_lanes: { acceptance_criteria: ['e2e'] },
        targets: [
          { id: 'cli::release', language: 'typescript', e2e_channels: ['unit'] },
          { id: 'cli', language: 'typescript', e2e_channels: ['release::unit'] },
        ],
      },
    };
    const outcome = makeOutcome({
      lane: 'e2e',
      target: 'cli::release',
      channel: 'unit',
      outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check' }],
    });
    const evaluation = evaluateVerification(srs, [outcome], {
      currentHashes: outcome.artifact_hashes,
    });
    expect(evaluation.valid).toBe(true);
    const cells = evaluation.cells.filter((c) => c.ref === 'AC-UC001-01' && c.lane === 'e2e');
    expect(cells.map((c) => [c.target, c.channel, c.status])).toEqual([
      ['cli::release', 'unit', 'verified'],
      ['cli', 'release::unit', 'missing'],
    ]);
    expect(computeVerificationChecks(evaluation).verification_complete).toBe(false);
  });

  it('derives acceptance criteria from use-cases.list and distinguishes E2E targets and channels', () => {
    const srsWithAc = {
      'use-cases': {
        list: [
          {
            uc_id: 'UC-001',
            name: 'Create Order',
            actors: ['Customer'],
            description: 'Create an order',
            acceptance_criteria: [
              {
                id: 'AC-UC001-01',
                scenario: 'Normal order creation',
                given: ['Customer is logged in'],
                when: ['Customer submits order'],
                then: ['Order is persisted'],
              },
            ],
          },
        ],
      },
      'verification-policy': {
        required_lanes: {
          acceptance_criteria: ['e2e'],
        },
        targets: [
          { id: 'legacy-app', language: 'typescript', e2e_channels: ['ui', 'api'] },
          { id: 'new-app', language: 'typescript', e2e_channels: ['ui', 'api'] },
        ],
      },
    };

    const props = deriveVerificationProperties(srsWithAc);
    expect(props).toHaveLength(1);
    expect(props[0]).toMatchObject({
      id: 'AC-UC001-01',
      kind: 'acceptance_criteria',
      source: 'use-cases.list.acceptance_criteria',
      description: 'Normal order creation',
    });

    const knownIds = collectKnownSrsIds(srsWithAc);
    expect(knownIds.has('UC-001')).toBe(true);
    expect(knownIds.has('AC-UC001-01')).toBe(true);

    const hashes = { 'srs/srs.md': 'sha256:srs1' };
    const apiOnlyOutcome = makeOutcome({
      lane: 'e2e',
      target: 'legacy-app',
      channel: 'api',
      artifact_hashes: hashes,
      outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false }],
    });

    const partialEval = evaluateVerification(srsWithAc, [apiOnlyOutcome], {
      currentHashes: hashes,
    });
    expect(partialEval.valid).toBe(true);
    expect(partialEval.cells).toHaveLength(4);
    expect(partialEval.gaps).toHaveLength(3);
    expect(
      partialEval.gaps.some(
        (g) => g.ref === 'AC-UC001-01' && g.target === 'legacy-app' && g.channel === 'ui',
      ),
    ).toBe(true);

    const allOutcomes = [
      apiOnlyOutcome,
      makeOutcome({
        lane: 'e2e',
        target: 'legacy-app',
        channel: 'ui',
        artifact_hashes: hashes,
        outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false }],
      }),
      makeOutcome({
        lane: 'e2e',
        target: 'new-app',
        channel: 'api',
        artifact_hashes: hashes,
        outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false }],
      }),
      makeOutcome({
        lane: 'e2e',
        target: 'new-app',
        channel: 'ui',
        artifact_hashes: { 'srs/srs.md': 'sha256:stale-hash' },
        outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false }],
      }),
    ];

    const staleEval = evaluateVerification(srsWithAc, allOutcomes, { currentHashes: hashes });
    expect(staleEval.gaps).toEqual([
      {
        ref: 'AC-UC001-01',
        kind: 'acceptance_criteria',
        lane: 'e2e',
        target: 'new-app',
        channel: 'ui',
        reason: 'stale',
      },
    ]);
  });

  it('computes verification_complete, no_stale_evidence, and controls_passed checks', () => {
    expect(VERIFICATION_AUTOMATED_CHECKS).toEqual([
      'verification_complete',
      'no_stale_evidence',
      'controls_passed',
    ]);

    const simpleSrs = {
      'use-cases': {
        list: [
          {
            uc_id: 'UC-001',
            name: 'Create Order',
            actors: ['Customer'],
            description: 'Create an order',
            acceptance_criteria: [
              {
                id: 'AC-UC001-01',
                scenario: 'Normal',
                given: ['a'],
                when: ['b'],
                then: ['c'],
              },
            ],
          },
        ],
      },
      'verification-policy': {
        required_lanes: {
          acceptance_criteria: ['e2e'],
        },
      },
    };
    const hashes = { 'srs/srs.md': 'sha256:srs1' };

    // Missing evidence -> verification_complete false, controls_passed false
    const emptyEval = evaluateVerification(simpleSrs, [], { currentHashes: hashes });
    expect(computeVerificationChecks(emptyEval)).toEqual({
      verification_complete: false,
      no_stale_evidence: true,
      controls_passed: false,
    });

    // Fresh passed evidence + passed negative control -> all true
    const completeOutcome = makeOutcome({
      lane: 'e2e',
      artifact_hashes: hashes,
      outcomes: [
        { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
        { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
      ],
    });
    const completeEval = evaluateVerification(simpleSrs, [completeOutcome], {
      currentHashes: hashes,
    });
    expect(computeVerificationChecks(completeEval)).toEqual({
      verification_complete: true,
      no_stale_evidence: true,
      controls_passed: true,
    });

    // Stale evidence -> no_stale_evidence false, verification_complete false, controls_passed false
    const staleEval = evaluateVerification(simpleSrs, [completeOutcome], {
      currentHashes: { 'srs/srs.md': 'sha256:changed' },
    });
    expect(computeVerificationChecks(staleEval)).toEqual({
      verification_complete: false,
      no_stale_evidence: false,
      controls_passed: false,
    });
  });

  it('fails controls_passed when only a subset of required property-lane pairs has passing negative controls', () => {
    const multiSrs = {
      'use-cases': {
        list: [
          {
            uc_id: 'UC-001',
            name: 'Create Order',
            actors: ['Customer'],
            description: 'Create an order',
            acceptance_criteria: [
              {
                id: 'AC-UC001-01',
                scenario: 'Normal',
                given: ['a'],
                when: ['b'],
                then: ['c'],
              },
              {
                id: 'AC-UC001-02',
                scenario: 'Edge',
                given: ['d'],
                when: ['e'],
                then: ['f'],
              },
            ],
          },
        ],
      },
      'verification-policy': {
        required_lanes: {
          acceptance_criteria: ['e2e'],
        },
      },
    };
    const hashes = { 'srs/srs.md': 'sha256:srs1' };

    const partialControlOutcome = makeOutcome({
      lane: 'e2e',
      artifact_hashes: hashes,
      outcomes: [
        { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
        { ref: 'AC-UC001-02', result: 'passed', strength: 'check', control: false },
        { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
      ],
    });
    const partialEval = evaluateVerification(multiSrs, [partialControlOutcome], {
      currentHashes: hashes,
    });
    expect(partialEval.summary.missing_negative_control_count).toBe(1);
    expect(partialEval.missing_negative_controls).toEqual([
      { ref: 'AC-UC001-02', lane: 'e2e', status: 'verified' },
    ]);
    expect(computeVerificationChecks(partialEval)).toEqual({
      verification_complete: true,
      no_stale_evidence: true,
      controls_passed: false,
    });

    const fullControlOutcome = makeOutcome({
      lane: 'e2e',
      artifact_hashes: hashes,
      outcomes: [
        { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
        { ref: 'AC-UC001-02', result: 'passed', strength: 'check', control: false },
        { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
        { ref: 'AC-UC001-02', result: 'failed', strength: 'check', control: true },
      ],
    });
    const fullEval = evaluateVerification(multiSrs, [fullControlOutcome], {
      currentHashes: hashes,
    });
    expect(fullEval.summary.missing_negative_control_count).toBe(0);
    expect(fullEval.missing_negative_controls).toEqual([]);
    expect(computeVerificationChecks(fullEval)).toEqual({
      verification_complete: true,
      no_stale_evidence: true,
      controls_passed: true,
    });
  });

  it('derives aggregate invariants and known IDs from domain-model.bounded_contexts[].aggregates', () => {
    const bcSrs = {
      'domain-model': {
        bounded_contexts: [
          {
            context_id: 'order-processing',
            name: 'Order Processing',
            aggregates: [
              {
                aggregate_id: 'order',
                name: 'Order',
                invariants: [
                  { inv_id: 'INV-ORD-001', rule: 'quantity >= 1' },
                  'INV-ORD-002: status is valid',
                ],
              },
            ],
          },
        ],
      },
    };
    const props = deriveVerificationProperties(bcSrs);
    expect(props.map((p) => p.id)).toEqual(['INV-ORD-001', 'INV-ORD-002']);
    expect(props[0]?.aggregate).toBe('Order');
    const knownIds = collectKnownSrsIds(bcSrs);
    expect(knownIds.has('INV-ORD-001')).toBe(true);
    expect(knownIds.has('INV-ORD-002')).toBe(true);
    expect(knownIds.has('order')).toBe(true);
  });

  it('auto-marks formal-model-omitted properties as not_applicable on model-check and lean-spec lanes', () => {
    const omitSrs = {
      'domain-model': {
        aggregates: [
          {
            aggregate_id: 'inventory',
            name: 'Inventory',
            invariants: [
              { inv_id: 'INV-INV-001', rule: 'held <= onHand' },
              { inv_id: 'INV-INV-002', rule: 'at most one record per order' },
              { inv_id: 'INV-INV-003', rule: 'onHand >= 0' },
            ],
          },
        ],
        formal_models: [
          {
            id: 'fm-1',
            language: 'quint',
            files: [{ path: 'quint/model.qnt' }],
            formalizes: [
              { ref: 'INV-INV-001', as: 'invariant', definition: 'INV_INV_001' },
              { ref: 'INV-INV-003', as: 'invariant', definition: 'INV_INV_003', partial: true },
            ],
            omits: [
              { ref: 'INV-INV-002', reason: 'Guaranteed by Map key structure' },
              { ref: 'INV-INV-003', reason: 'Partial omission note' },
            ],
          },
        ],
      },
      'verification-policy': {
        required_lanes: {
          invariant: ['model-check', 'lean-spec', 'lean-impl'],
        },
      },
    };

    const res = evaluateVerification(omitSrs, []);

    // INV-INV-002 is omitted and not formalized anywhere -> model-check & lean-spec are not_applicable, lean-impl is missing
    const inv2Mc = res.cells.find((c) => c.ref === 'INV-INV-002' && c.lane === 'model-check');
    const inv2Ls = res.cells.find((c) => c.ref === 'INV-INV-002' && c.lane === 'lean-spec');
    const inv2Li = res.cells.find((c) => c.ref === 'INV-INV-002' && c.lane === 'lean-impl');
    expect(inv2Mc?.status).toBe('not_applicable');
    expect(inv2Mc?.gap).toBe(false);
    expect(inv2Mc?.note).toBe('Guaranteed by Map key structure');
    expect(inv2Ls?.status).toBe('not_applicable');
    expect(inv2Ls?.gap).toBe(false);
    expect(inv2Ls?.note).toBe('Guaranteed by Map key structure');
    expect(inv2Li?.status).toBe('missing');
    expect(inv2Li?.gap).toBe(true);

    // INV-INV-003 is partially formalized -> NOT auto-omitted on model-check/lean-spec
    const inv3Mc = res.cells.find((c) => c.ref === 'INV-INV-003' && c.lane === 'model-check');
    expect(inv3Mc?.status).toBe('missing');
    expect(inv3Mc?.gap).toBe(true);

    // Gaps should not include INV-INV-002 on model-check or lean-spec
    expect(res.gaps.some((g) => g.ref === 'INV-INV-002' && g.lane === 'model-check')).toBe(false);
    expect(res.gaps.some((g) => g.ref === 'INV-INV-002' && g.lane === 'lean-spec')).toBe(false);
    expect(res.gaps.some((g) => g.ref === 'INV-INV-002' && g.lane === 'lean-impl')).toBe(true);
    expect(res.summary.not_applicable_cells).toBe(2);

    // Explicit evidence takes precedence over formal_models[].omits[]
    const explicitOutcome = makeOutcome({
      lane: 'model-check',
      artifact_hashes: { 'srs.md': 'sha256:a' },
      outcomes: [
        {
          ref: 'INV-INV-002',
          result: 'passed',
          strength: 'bounded',
          note: 'Explicit check ran',
        },
      ],
    });
    const resWithEvidence = evaluateVerification(omitSrs, [explicitOutcome], {
      currentHashes: { 'srs.md': 'sha256:a' },
    });
    const inv2McExplicit = resWithEvidence.cells.find(
      (c) => c.ref === 'INV-INV-002' && c.lane === 'model-check',
    );
    expect(inv2McExplicit?.status).toBe('verified');
    expect(inv2McExplicit?.result).toBe('passed');
    expect(inv2McExplicit?.note).toBe('Explicit check ran');
  });
});
