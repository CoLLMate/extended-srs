// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, beforeAll } from 'vitest';
import {
  initializeExtendedSRSSchemas,
  parseExtendedSRS,
  validateExtendedSRSFile,
  normalizeSrsForVerification,
  deriveVerificationProperties,
  collectKnownSrsIds,
  analyzeFormalModels,
  evaluateVerification,
} from '../src';
import { createCoreApi } from '../src/api';

function buildSingleBlockOfficialSrs(): string {
  return `# Order Fulfillment SRS

<!--@srs: manifest
format: "extended-srs/v1"
schema_version: "1.1.0"
project_name: "Order Fulfillment"
verification_evidence_dir: "verification/evidence"
@srs-->

<!--@srs: constraints
technical:
  - id: "C-001"
    description: "Each aggregate updates in its own transaction"
  - id: "ASM-001"
    description: "Messages are delivered at least once"
@srs-->

<!--@srs: domain-model
bounded_contexts:
  - context_id: "BC-ORD"
    name: "Ordering"
    description: "Order lifecycle context"
    aggregates:
      - name: "Order"
        description: "Customer order aggregate"
        root_entity: "Order"
        entities:
          - name: "Order"
            attributes: []
        invariants:
          - id: "INV-ORD-001"
            rule: "quantity > 0"
            description: "Order quantity must be positive"
          - id: "INV-ORD-002"
            rule: "status != confirmed || !cancelled"
            description: "Confirmed order cannot be cancelled"
  - context_id: "BC-INV"
    name: "Inventory"
    description: "Stock reservation context"
    aggregates:
      - name: "Stock"
        description: "Inventory stock aggregate"
        root_entity: "Stock"
        entities:
          - name: "Stock"
            attributes: []
        invariants:
          - id: "INV-STK-001"
            rule: "available >= 0"
            description: "Available stock never becomes negative"
system_properties:
  - prop_id: "SAF-001"
    kind: "safety"
    aggregates: ["Order", "Stock"]
    req_id: "FR-001"
    description: "Confirmed orders always have reserved stock"
  - prop_id: "EVC-001"
    kind: "eventual_consistency"
    aggregates: ["Order", "Stock"]
    assumptions: ["ASM-001"]
    description: "Every accepted order reaches a terminal state"
formal_models:
  - id: "order-model"
    language: "quint"
    files:
      - path: "quint/order.qnt"
    formalizes:
      - ref: "INV-ORD-001"
        as: "invariant"
        definition: "INV_ORD_001"
      - ref: "SAF-001"
        as: "invariant"
        definition: "SAF_001"
@srs-->

<!--@srs: use-cases
list:
  - uc_id: "UC-001"
    name: "Place Order"
    actors: ["Customer"]
    description: "Customer places a new order"
    acceptance_criteria:
      - id: "AC-001"
        scenario: "Order is confirmed when stock is available"
        given:
          - "Stock has 5 units"
        when:
          - "Customer orders 2 units"
        then:
          - "Order is confirmed"
      - id: "AC-002"
        scenario: "Order is rejected when stock is insufficient"
        given:
          - "Stock has 1 unit"
        when:
          - "Customer orders 3 units"
        then:
          - "Order is rejected"
@srs-->

<!--@srs: verification-policy
required_lanes:
  invariant: ["quint-bmc"]
  acceptance_criteria: ["bdd-e2e"]
targets:
  - id: "ts-app"
    language: "typescript"
@srs-->
`;
}

function buildSplitBlockOfficialSrs(): string {
  return `# Order Fulfillment SRS (Split Notation)

<!--@srs: manifest
format: "extended-srs/v1"
schema_version: "1.1.0"
project_name: "Order Fulfillment Split"
verification_evidence_dir: "verification/evidence"
@srs-->

<!--@srs: domain-model: bounded_contexts[0]
context_id: "BC-ORD"
name: "Ordering"
description: "Order lifecycle context"
aggregates:
  - name: "Order"
    description: "Customer order aggregate"
    root_entity: "Order"
    entities:
      - name: "Order"
        attributes: []
    invariants:
      - id: "INV-ORD-001"
        rule: "quantity > 0"
        description: "Order quantity must be positive"
@srs-->

<!--@srs: domain-model: bounded_contexts[1]
context_id: "BC-INV"
name: "Inventory"
description: "Stock reservation context"
aggregates:
  - name: "Stock"
    description: "Inventory stock aggregate"
    root_entity: "Stock"
    entities:
      - name: "Stock"
        attributes: []
    invariants:
      - id: "INV-STK-001"
        rule: "available >= 0"
        description: "Available stock never becomes negative"
@srs-->

<!--@srs: use-cases: list[0]
uc_id: "UC-001"
name: "Place Order"
actors: ["Customer"]
description: "Customer places a new order"
acceptance_criteria:
  - id: "AC-001"
    scenario: "Order is confirmed when stock is available"
    given:
      - "Stock has 5 units"
    when:
      - "Customer orders 2 units"
    then:
      - "Order is confirmed"
@srs-->

<!--@srs: use-cases: list[1]
uc_id: "UC-002"
name: "Cancel Order"
actors: ["Customer"]
description: "Customer cancels an unconfirmed order"
acceptance_criteria:
  - id: "AC-002"
    scenario: "Pending order is cancelled"
    given:
      - "Order is pending"
    when:
      - "Customer cancels the order"
    then:
      - "Order is cancelled"
@srs-->
`;
}

describe('SRS verification extraction boundary (normalizeSrsForVerification)', () => {
  beforeAll(async () => {
    await initializeExtendedSRSSchemas();
  });

  it('validates single-block official Schema SRS and normalizes bounded_contexts[].aggregates, use-cases, policy, and formal_models', async () => {
    const markdown = buildSingleBlockOfficialSrs();
    const validation = await validateExtendedSRSFile(markdown, 'srs.md');
    expect(validation.errors).toEqual([]);
    expect(validation.isValid).toBe(true);

    const parsed = parseExtendedSRS(markdown);
    expect(parsed.srsData).toBeDefined();

    const core = createCoreApi();
    const aggregated = await core.aggregateDocuments([{ path: 'srs.md', content: markdown }], {
      allowStandalone: true,
    });

    for (const srs of [parsed.srsData, aggregated.aggregate.srs]) {
      const normalized = normalizeSrsForVerification(srs);
      expect(normalized.aggregates.map((a) => a.name)).toEqual(['Order', 'Stock']);
      expect(normalized.aggregates.map((a) => a.boundedContext)).toEqual(['Ordering', 'Inventory']);
      expect(normalized.acceptanceCriteria.map((ac) => ac.id)).toEqual(['AC-001', 'AC-002']);
      expect(normalized.formalModels.map((m) => m.id)).toEqual(['order-model']);
      expect(normalized.verificationEvidenceDir).toBe('verification/evidence');
      expect(normalized.verificationPolicy?.targets?.[0]?.id).toBe('ts-app');

      const props = deriveVerificationProperties(srs);
      expect(props.map((p) => p.id)).toEqual([
        'INV-ORD-001',
        'INV-ORD-002',
        'INV-STK-001',
        'SAF-001',
        'EVC-001',
        'C-001',
        'ASM-001',
        'AC-001',
        'AC-002',
      ]);

      const knownIds = collectKnownSrsIds(srs);
      expect(knownIds.has('INV-ORD-001')).toBe(true);
      expect(knownIds.has('INV-STK-001')).toBe(true);
      expect(knownIds.has('UC-001')).toBe(true);
      expect(knownIds.has('AC-001')).toBe(true);
      expect(knownIds.has('Order')).toBe(true);

      const formalAnalysis = analyzeFormalModels(srs);
      expect(formalAnalysis.valid).toBe(true);

      const evalResult = evaluateVerification(srs, []);
      expect(evalResult.properties.map((p) => p.id)).toEqual(props.map((p) => p.id));
    }
  });

  it('validates split-block path notation (list[N], bounded_contexts[N]) with Ajv and extracts all invariants and acceptance criteria', async () => {
    const markdown = buildSplitBlockOfficialSrs();
    const validation = await validateExtendedSRSFile(markdown, 'split-srs.md');
    expect(validation.errors).toEqual([]);
    expect(validation.isValid).toBe(true);

    const parsed = parseExtendedSRS(markdown);
    const core = createCoreApi();
    const aggregated = await core.aggregateDocuments(
      [{ path: 'split-srs.md', content: markdown }],
      { allowStandalone: true },
    );

    for (const srs of [parsed.srsData, aggregated.aggregate.srs]) {
      const normalized = normalizeSrsForVerification(srs);
      expect(normalized.aggregates.map((a) => a.name)).toEqual(['Order', 'Stock']);
      expect(normalized.useCases.map((uc) => uc.id)).toEqual(['UC-001', 'UC-002']);
      expect(normalized.acceptanceCriteria.map((ac) => ac.id)).toEqual(['AC-001', 'AC-002']);

      const props = deriveVerificationProperties(srs);
      expect(props.map((p) => p.id)).toEqual(['INV-ORD-001', 'INV-STK-001', 'AC-001', 'AC-002']);
    }
  });

  it('supports top-level aggregates and snake_case section keys for backward compatibility', () => {
    const legacySrs = {
      manifest: { verification_evidence_dir: '.verification/custom' },
      domain_model: {
        aggregates: [
          {
            aggregate_id: 'AGG-1',
            name: 'LegacyOrder',
            invariants: [{ id: 'INV-LEG-001', description: 'Legacy invariant' }],
          },
        ],
      },
      use_cases: {
        use_cases: [
          {
            uc_id: 'UC-LEG-1',
            name: 'Legacy UC',
            acceptance_criteria: [{ ac_id: 'AC-LEG-1', description: 'Legacy AC' }],
          },
        ],
      },
      verification_policy: {
        required_lanes: { invariant: ['quint-bmc'] },
      },
    };

    const normalized = normalizeSrsForVerification(legacySrs);
    expect(normalized.verificationEvidenceDir).toBe('.verification/custom');
    expect(normalized.aggregates.map((a) => a.name)).toEqual(['LegacyOrder']);
    expect(normalized.acceptanceCriteria.map((ac) => ac.id)).toEqual(['AC-LEG-1']);
    expect(normalized.verificationPolicy?.required_lanes).toEqual({ invariant: ['quint-bmc'] });
  });

  it('negative control (#61 & #62): detects missing bounded_contexts[].aggregates and missing list[N] split blocks', async () => {
    const splitMarkdown = buildSplitBlockOfficialSrs();
    const validation = await validateExtendedSRSFile(splitMarkdown, 'split-srs.md');
    expect(validation.isValid).toBe(true);

    const parsed = parseExtendedSRS(splitMarkdown);
    const rawSrs = parsed.srsData as Record<string, unknown>;

    // Negative control #61: a naive extractor reading only domain-model.aggregates misses bounded_contexts
    const rawDm = rawSrs['domain-model'] as Record<string, unknown>;
    expect(Array.isArray(rawDm.aggregates)).toBe(false);

    // Negative control #62: a naive extractor reading only use-cases.list misses list[0]/list[1]
    const rawUc = rawSrs['use-cases'] as Record<string, unknown>;
    expect(Array.isArray(rawUc.list)).toBe(false);

    // Normalization boundary recovers both
    const props = deriveVerificationProperties(rawSrs);
    expect(props.filter((p) => p.kind === 'invariant').map((p) => p.id)).toEqual([
      'INV-ORD-001',
      'INV-STK-001',
    ]);
    expect(props.filter((p) => p.kind === 'acceptance_criteria').map((p) => p.id)).toEqual([
      'AC-001',
      'AC-002',
    ]);
  });
});
