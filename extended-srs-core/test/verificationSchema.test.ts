// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
/**
 * Positive and negative schema tests for Delivery 1 verification schema extensions:
 * - manifest.verification_evidence_dir
 * - constraints.{technical,business,regulatory} ID-bearing items
 * - domain-model.system_properties[] and formal_models[]
 * - verification-policy-schema.json
 * - verification-outcome-schema.json
 */

import { describe, it, expect, beforeAll } from 'vitest';
import {
  initializeExtendedSRSSchemas,
  getAjvInstance,
  schemaMap,
  validateExtendedSRSFile,
} from '../src';

function buildValidSrsWithVerification(): string {
  return `# Order Saga SRS

<!--@srs: manifest
format: "extended-srs/v1"
schema_version: "1.1.0"
project_name: "Order Saga"
verification_evidence_dir: ".verification/evidence"
@srs-->

<!--@srs: constraints
technical:
  - "Legacy plain string constraint"
  - id: "C-001"
    description: "注文・在庫・決済は別々の集約であり、1回のトランザクションで同時更新しない"
  - id: "ASM-001"
    description: "メッセージは遅延・重複しうるが、再送により最終的には少なくとも1回届く"
business:
  - id: "C-BIZ-001"
    description: "在庫数を超える引き当ては不可"
regulatory:
  - "個人情報保護法に準拠する"
@srs-->

<!--@srs: domain-model
system_properties:
  - prop_id: "SAF-001"
    kind: "safety"
    aggregates: ["Order", "Payment"]
    req_id: "NFR-001"
    description: "課金は確定した注文にだけ、高々1回行われる"
  - prop_id: "EVC-001"
    kind: "eventual_consistency"
    aggregates: ["Order", "Inventory", "Payment"]
    assumptions: ["ASM-001"]
    description: "受け付けた注文は、いずれCONFIRMED・CANCELLED・FAILEDのいずれかで終わる"
formal_models:
  - id: "order-saga"
    name: "Order Saga Quint Model"
    description: "注文・在庫・決済の非同期協調モデル"
    language: "quint"
    language_version: "0.35.0"
    files:
      - path: "quint/order_saga.qnt"
        description: "本体モデル"
      - path: "quint/order_saga_test.qnt"
    formalizes:
      - ref: "SAF-001"
        as: "invariant"
        definition: "SAF_001"
        file: "quint/order_saga.qnt"
      - ref: "EVC-001"
        as: "temporal"
        definition: "EVC_001"
      - ref: "ASM-001"
        as: "assumption"
        definition: "systemFairness"
      - ref: "C-001"
        as: "structure"
        note: "各アクションは1集約のみ更新し、集約間はメッセージ集合で接続"
      - ref: "INV-ORD-001"
        as: "invariant"
        definition: "INV_ORD_001"
        partial: true
        note: "数量のみ。金額はモデル対象外"
    omits:
      - ref: "INV-PAY-001"
        reason: "モデルは金額を持たない（実装証明とPBTで担保）"
  - id: "order-saga-tla"
    language: "tlaplus"
    files:
      - path: "tla/OrderSaga.tla"
@srs-->

<!--@srs: verification-policy
required_lanes:
  invariant: ["model-check", "lean-impl"]
  safety: ["model-check", "lean-spec"]
  eventual_consistency: ["model-check"]
  acceptance_criteria: ["e2e"]
model_check:
  profiles:
    - name: "small"
      bounds: { orders: 1, skus: 1, stock: 1, max_qty: 1 }
    - name: "concurrent"
      bounds: { orders: 2, skus: 1, stock: 1, max_qty: 1 }
targets:
  - id: "app-ts"
    language: "typescript"
    e2e_channels: ["ui", "api"]
@srs-->
`;
}

describe('Delivery 1 verification schema extensions', () => {
  beforeAll(async () => {
    await initializeExtendedSRSSchemas();
  });

  describe('schema registration', () => {
    it('registers verification-policy and verification-outcome schemas in schemaMap and AJV', () => {
      expect(schemaMap['verification-policy-schema.json']).toBeDefined();
      expect(schemaMap['verification-outcome-schema.json']).toBeDefined();

      const ajv = getAjvInstance();
      expect(ajv).toBeDefined();
      expect(ajv!.getSchema('./schemas/verification-policy-schema.json')).toBeDefined();
      expect(ajv!.getSchema('./schemas/verification-outcome-schema.json')).toBeDefined();
    });
  });

  describe('positive cases', () => {
    it('validates a full SRS using all Delivery 1 schema extensions without errors or warnings', async () => {
      const result = await validateExtendedSRSFile(buildValidSrsWithVerification());
      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
    });

    it('keeps existing minimal SRS without new fields valid (backward compatibility)', async () => {
      const minimalSrs = `# Minimal SRS
<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Legacy Project"
@srs-->
<!--@srs: constraints
technical:
  - "Node.js 24"
@srs-->
`;
      const result = await validateExtendedSRSFile(minimalSrs);
      expect(result.isValid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('validates valid VerificationOutcome JSON documents', () => {
      const ajv = getAjvInstance()!;
      const validateOutcome = ajv.getSchema('./schemas/verification-outcome-schema.json')!;

      const e2eOutcome = {
        schema_version: '1.0',
        lane: 'e2e',
        target: 'app-ts',
        channel: 'ui',
        tool: { name: 'playwright', version: '1.52.0' },
        execution_mode: 'rerun',
        ran_at: '2026-12-10T05:00:00Z',
        artifact_hashes: {
          'srs/srs.md': 'sha256:9f2a0000',
          'src/test/e2e/order.spec.ts': 'sha256:4c180000',
        },
        outcomes: [
          {
            ref: 'AC-UC001-01',
            result: 'passed',
            strength: 'check',
            control: false,
          },
        ],
      };
      expect(validateOutcome(e2eOutcome)).toBe(true);

      const modelCheckOutcome = {
        schema_version: '1.0',
        lane: 'model-check',
        tool: { name: 'quint', version: '0.35.0' },
        execution_mode: 'historical',
        ran_at: '2026-12-10T06:00:00Z',
        artifact_hashes: {
          'quint/order_saga.qnt': 'sha256:1234abcd',
        },
        outcomes: [
          {
            ref: 'SAF-001',
            result: 'proved',
            strength: 'exhaustive',
            control: false,
            scope: { profile: 'small', orders: 1, skus: 1 },
          },
          {
            ref: 'SAF-001',
            result: 'failed',
            strength: 'bounded',
            control: true,
            note: 'Negative control detected double charge',
          },
        ],
      };
      expect(validateOutcome(modelCheckOutcome)).toBe(true);
    });
  });

  describe('negative cases', () => {
    it('rejects parent traversal and absolute paths in manifest.verification_evidence_dir', async () => {
      for (const badPath of ['../evidence', 'a/../evidence', '/etc/evidence', '\\abs\\evidence']) {
        const srs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Bad Path"
verification_evidence_dir: "${badPath.replace(/\\/g, '\\\\')}"
@srs-->`;
        const result = await validateExtendedSRSFile(srs);
        expect(result.isValid, `expected "${badPath}" to be rejected`).toBe(false);
      }
    });

    it('rejects parent traversal, absolute paths, and invalid extensions in formal_models[].files[].path', async () => {
      for (const badPath of [
        '../outside.qnt',
        'quint/../outside.qnt',
        '/abs/order.qnt',
        'quint/order.txt',
        'quint/order.qnt.bak',
      ]) {
        const srs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Bad Model Path"
@srs-->
<!--@srs: domain-model
formal_models:
  - id: "m1"
    language: "quint"
    files:
      - path: "${badPath}"
@srs-->`;
        const result = await validateExtendedSRSFile(srs);
        expect(result.isValid, `expected "${badPath}" to be rejected`).toBe(false);
      }
    });

    it('rejects missing definition in formalizes[] when as is not structure', async () => {
      for (const asKind of ['invariant', 'temporal', 'assumption']) {
        const srs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Missing Definition"
@srs-->
<!--@srs: domain-model
formal_models:
  - id: "m1"
    language: "quint"
    files:
      - path: "quint/m1.qnt"
    formalizes:
      - ref: "SAF-001"
        as: "${asKind}"
@srs-->`;
        const result = await validateExtendedSRSFile(srs);
        expect(result.isValid, `expected as="${asKind}" without definition to be rejected`).toBe(
          false,
        );
      }
    });

    it('rejects out-of-vocabulary language and system_properties kind', async () => {
      const badLangSrs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Bad Lang"
@srs-->
<!--@srs: domain-model
formal_models:
  - id: "m1"
    language: "alloy"
    files:
      - path: "quint/m1.qnt"
@srs-->`;
      expect((await validateExtendedSRSFile(badLangSrs)).isValid).toBe(false);

      const badKindSrs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Bad Kind"
@srs-->
<!--@srs: domain-model
system_properties:
  - prop_id: "P-1"
    kind: "liveness"
    description: "invalid kind"
@srs-->`;
      expect((await validateExtendedSRSFile(badKindSrs)).isValid).toBe(false);
    });

    it('rejects constraint object without description', async () => {
      const srs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Bad Constraint"
@srs-->
<!--@srs: constraints
technical:
  - id: "C-001"
@srs-->`;
      expect((await validateExtendedSRSFile(srs)).isValid).toBe(false);
    });

    it('rejects unstructured or empty bounds in verification-policy.model_check.profiles', async () => {
      const stringBoundsSrs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Bad Bounds"
@srs-->
<!--@srs: verification-policy
model_check:
  profiles:
    - name: "small"
      bounds: "orders=1"
@srs-->`;
      expect((await validateExtendedSRSFile(stringBoundsSrs)).isValid).toBe(false);

      const emptyBoundsSrs = `<!--@srs: manifest
format: "extended-srs/v1"
project_name: "Empty Bounds"
@srs-->
<!--@srs: verification-policy
model_check:
  profiles:
    - name: "small"
      bounds: {}
@srs-->`;
      expect((await validateExtendedSRSFile(emptyBoundsSrs)).isValid).toBe(false);
    });

    it('rejects out-of-vocabulary result, strength, and execution_mode in VerificationOutcome', () => {
      const ajv = getAjvInstance()!;
      const validateOutcome = ajv.getSchema('./schemas/verification-outcome-schema.json')!;

      const base = {
        schema_version: '1.0',
        lane: 'model-check',
        tool: { name: 'quint' },
        execution_mode: 'rerun',
        ran_at: '2026-12-10T05:00:00Z',
        artifact_hashes: { 'srs.md': 'sha256:abcd' },
        outcomes: [{ ref: 'SAF-001', result: 'passed', strength: 'bounded' }],
      };
      expect(validateOutcome(base)).toBe(true);

      expect(
        validateOutcome({
          ...base,
          outcomes: [{ ref: 'SAF-001', result: 'ok', strength: 'bounded' }],
        }),
      ).toBe(false);

      expect(
        validateOutcome({
          ...base,
          outcomes: [{ ref: 'SAF-001', result: 'passed', strength: 'high' }],
        }),
      ).toBe(false);

      expect(
        validateOutcome({
          ...base,
          execution_mode: 'manual',
        }),
      ).toBe(false);

      expect(
        validateOutcome({
          ...base,
          ran_at: 'not-a-timestamp',
        }),
      ).toBe(false);
    });
  });
});
