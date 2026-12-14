// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { createSRSFixture } from './fixture.js';
import { withMCP, withMCPClient, document, manifest } from './mcpClient.js';

function sha256(content) {
  return `sha256:${createHash('sha256').update(content).digest('hex')}`;
}

const VALID_QUINT_MODEL = `module OrderModel {
  var total: int
  action init = { total' = 0 }
  // @srs-ref INV-ORD-001: Order total must never be negative
  val nonNegativeTotal = total >= 0
}
`;

function createVerificationProject(options = {}) {
  const {
    modelPath = 'models/order.qnt',
    evidenceDir = '.verification/evidence',
    includeFormalModels = true,
  } = options;

  const manifestObj = {
    ...manifest(['domain-model.md', 'verification-policy.md']),
    ...(evidenceDir ? { verification_evidence_dir: evidenceDir } : {}),
  };

  const domainModel = {
    aggregates: [
      {
        name: 'Order',
        root_entity: 'Order',
        invariants: [
          { id: 'INV-ORD-001', description: 'Order total must never be negative' },
          { id: 'INV-ORD-002', description: 'Order display label is non-empty' },
        ],
      },
    ],
    ...(includeFormalModels
      ? {
          formal_models: [
            {
              id: 'FM-ORD-001',
              language: 'quint',
              files: [{ path: modelPath }],
              formalizes: [
                {
                  ref: 'INV-ORD-001',
                  as: 'invariant',
                  definition: 'nonNegativeTotal',
                  file: modelPath,
                },
              ],
              omits: [
                {
                  ref: 'INV-ORD-002',
                  reason: 'Display formatting is outside state-transition scope',
                },
              ],
            },
          ],
        }
      : {}),
  };

  const verificationPolicy = {
    required_lanes: {
      invariant: ['model_check'],
    },
  };

  return {
    'srs.md': document({ manifest: manifestObj }),
    'domain-model.md': document({ 'domain-model': domainModel }),
    'verification-policy.md': document({ 'verification-policy': verificationPolicy }),
  };
}

test('validate_extended_srs analyzes formal_models when present and omits it when absent', async (t) => {
  const fxWithout = await createSRSFixture({
    files: createVerificationProject({ includeFormalModels: false }),
  });
  t.after(() => fxWithout.cleanup());

  await withMCP(fxWithout, async (call) => {
    const res = await call('validate_extended_srs');
    assert.equal(res.success, true);
    assert.equal(res.result.formalModels, undefined);
  });

  const fxWith = await createSRSFixture({
    files: {
      ...createVerificationProject({ includeFormalModels: true }),
      'models/order.qnt': VALID_QUINT_MODEL,
    },
  });
  t.after(() => fxWith.cleanup());

  await withMCP(fxWith, async (call) => {
    const res = await call('validate_extended_srs');
    assert.equal(res.success, true);
    assert.ok(res.result.formalModels);
    assert.equal(res.result.formalModels.valid, true, JSON.stringify(res.result.formalModels));
    assert.deepEqual(res.result.formalModels.files_loaded, ['models/order.qnt']);
    assert.deepEqual(res.result.formalModels.files_unloaded, []);
    const inv1 = res.result.formalModels.coverage.find((c) => c.ref === 'INV-ORD-001');
    const inv2 = res.result.formalModels.coverage.find((c) => c.ref === 'INV-ORD-002');
    assert.equal(inv1?.status, 'formalized');
    assert.equal(inv2?.status, 'omitted');
  });
});

test('validate_extended_srs handles missing model file and rejects path traversal and symlinks', async (t) => {
  const fxMissing = await createSRSFixture({
    files: createVerificationProject({ modelPath: 'models/missing.qnt' }),
  });
  t.after(() => fxMissing.cleanup());

  await withMCP(fxMissing, async (call) => {
    const res = await call('validate_extended_srs');
    assert.equal(res.success, true);
    assert.equal(res.result.formalModels.valid, false);
    assert.deepEqual(res.result.formalModels.files_loaded, []);
    assert.ok(
      res.result.formalModels.diagnostics.some((d) => d.code === 'FORMAL_MODEL_FILE_MISSING'),
      JSON.stringify(res.result.formalModels.diagnostics),
    );
  });

  const fxTraversal = await createSRSFixture({
    files: createVerificationProject({ modelPath: '../escape.qnt' }),
  });
  t.after(() => fxTraversal.cleanup());

  await withMCP(fxTraversal, async (call) => {
    const res = await call('validate_extended_srs');
    assert.equal(res.success, true);
    assert.equal(res.result.formalModels.valid, false);
    assert.ok(
      res.result.formalModels.diagnostics.some((d) => d.code === 'FORMAL_MODEL_UNSAFE_PATH'),
      JSON.stringify(res.result.formalModels.diagnostics),
    );
  });

  const fxSymlink = await createSRSFixture({
    files: createVerificationProject({ modelPath: 'models/link.qnt' }),
  });
  t.after(() => fxSymlink.cleanup());
  await fs.mkdir(path.join(fxSymlink.specRoot, 'models'), { recursive: true });
  await fs.writeFile(path.join(fxSymlink.specRoot, 'models/real.qnt'), VALID_QUINT_MODEL, 'utf8');
  await fs.symlink(
    path.join(fxSymlink.specRoot, 'models/real.qnt'),
    path.join(fxSymlink.specRoot, 'models/link.qnt'),
  );

  await withMCP(fxSymlink, async (call) => {
    const res = await call('validate_extended_srs');
    assert.equal(res.success, true);
    assert.equal(res.result.formalModels.valid, false);
    assert.ok(
      res.result.formalModels.diagnostics.some((d) => d.code === 'FORMAL_MODEL_UNSAFE_PATH'),
      JSON.stringify(res.result.formalModels.diagnostics),
    );
  });
});

test('get_verification_coverage and get_verification_gaps compute freshness, controls, and gaps', async (t) => {
  const projectFiles = createVerificationProject();
  const modelContent = VALID_QUINT_MODEL;
  const evidenceJson = JSON.stringify({
    schema_version: '1.0',
    lane: 'model_check',
    tool: { name: 'quint', version: '0.24.0' },
    execution_mode: 'rerun',
    ran_at: '2026-12-10T05:00:00Z',
    artifact_hashes: {
      'models/order.qnt': sha256(modelContent),
    },
    outcomes: [
      { ref: 'INV-ORD-001', result: 'passed', strength: 'bounded', control: false },
      { ref: 'INV-ORD-002', result: 'not_applicable', strength: 'check', control: false },
    ],
  });
  const controlJsonl =
    JSON.stringify({
      schema_version: '1.0',
      lane: 'model_check',
      tool: { name: 'quint', version: '0.24.0' },
      execution_mode: 'rerun',
      ran_at: '2026-12-10T05:01:00Z',
      artifact_hashes: {
        'models/order.qnt': sha256(modelContent),
      },
      outcomes: [{ ref: 'INV-ORD-001', result: 'failed', strength: 'bounded', control: true }],
    }) + '\n';

  const fx = await createSRSFixture({
    files: {
      ...projectFiles,
      'models/order.qnt': modelContent,
      '.verification/evidence/mc.json': evidenceJson,
      '.verification/evidence/controls.jsonl': controlJsonl,
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const cov = await call('get_verification_coverage');
    assert.equal(cov.success, true);
    assert.equal(cov.result.summary.verified_cells, 1);
    assert.equal(cov.result.summary.not_applicable_cells, 1);
    assert.equal(cov.result.summary.gap_count, 0);
    assert.equal(cov.result.summary.stale_outcomes, 0);
    assert.equal(cov.result.summary.control_passed, 1);
    assert.equal(cov.result.summary.formal_model.formalized, 1);
    assert.equal(cov.result.summary.formal_model.omitted, 1);

    const gaps = await call('get_verification_gaps', { lane: 'model_check' });
    assert.equal(gaps.success, true);
    assert.equal(gaps.result.summary.gap_count, 0);
    assert.equal(gaps.result.summary.not_applicable_count, 1);
    assert.equal(gaps.result.summary.stale_outcome_count, 0);
    assert.equal(gaps.result.summary.missing_negative_control_count, 0);
    assert.equal(gaps.result.summary.formal_model_gap_count, 1);
  });

  // Modify the model file so recorded SHA-256 becomes stale
  await fx.writeFile('models/order.qnt', `${modelContent}\n// modified\n`);

  await withMCP(fx, async (call) => {
    const gaps = await call('get_verification_gaps');
    assert.equal(gaps.success, true);
    assert.equal(gaps.result.summary.stale_outcome_count, 2);
    assert.equal(gaps.result.summary.gap_count, 1);
    assert.equal(gaps.result.gaps[0].ref, 'INV-ORD-001');
    assert.equal(gaps.result.gaps[0].reason, 'stale');
    assert.equal(gaps.result.summary.failed_or_stale_control_count, 1);
    assert.equal(gaps.result.summary.missing_negative_control_count, 1);
  });
});

test('get_verification_gaps reports unsafe evidence directory and parse errors', async (t) => {
  const fxUnsafe = await createSRSFixture({
    files: createVerificationProject({ evidenceDir: '../outside-evidence' }),
  });
  t.after(() => fxUnsafe.cleanup());

  await withMCP(fxUnsafe, async (call) => {
    const res = await call('get_verification_gaps');
    assert.equal(res.success, true);
    assert.ok(
      res.result.diagnostics.some((d) => d.code === 'VERIFICATION_EVIDENCE_UNSAFE_DIR'),
      JSON.stringify(res.result.diagnostics),
    );
  });

  const fxMalformed = await createSRSFixture({
    files: {
      ...createVerificationProject(),
      'models/order.qnt': VALID_QUINT_MODEL,
      '.verification/evidence/broken.json': '{not-valid-json',
      '.verification/evidence/nested/broken.jsonl': '{"ok":true}\n\n{not-valid-jsonl\n',
      '.verification/evidence/nested/array.json': JSON.stringify([
        {
          schema_version: '1.0',
          lane: 'model_check',
          tool: { name: 'quint', version: '0.24.0' },
          execution_mode: 'rerun',
          ran_at: '2026-12-10T05:00:00Z',
          artifact_hashes: {
            '../secret.txt': 'sha256:0000',
            'models/not-found.qnt': 'sha256:0000',
          },
          outcomes: [{ ref: 'INV-ORD-001', result: 'passed', strength: 'bounded' }],
        },
      ]),
    },
  });
  t.after(() => fxMalformed.cleanup());

  await withMCP(fxMalformed, async (call) => {
    const res = await call('get_verification_coverage', { lane: 'model_check' });
    assert.equal(res.success, true);
    assert.ok(
      res.result.diagnostics.some((d) => d.code === 'VERIFICATION_EVIDENCE_PARSE_ERROR'),
      JSON.stringify(res.result.diagnostics),
    );
    assert.ok(
      res.result.diagnostics.some((d) => d.code === 'VERIFICATION_ARTIFACT_UNSAFE_PATH'),
      JSON.stringify(res.result.diagnostics),
    );
  });

  const fxNoEvidence = await createSRSFixture({
    files: createVerificationProject({ evidenceDir: null }),
  });
  t.after(() => fxNoEvidence.cleanup());

  await withMCP(fxNoEvidence, async (call) => {
    const res = await call('get_verification_coverage');
    assert.equal(res.success, true);
    assert.equal(res.result.evidence_dir, null);
    assert.deepEqual(res.result.evidence_files, []);
  });
});

test('MCP resources expose Quint modeling, negative-control/type, and workflow guides', async (t) => {
  const fx = await createSRSFixture({
    files: createVerificationProject(),
  });
  t.after(() => fx.cleanup());

  await withMCPClient(fx, async (client) => {
    const { resources } = await client.listResources();
    assert.equal(resources.length, 6);
    const uris = resources.map((r) => r.uri).sort();
    assert.deepEqual(uris, [
      'extended-srs://guides/e2e-and-brownfield-workflow',
      'extended-srs://guides/lean-proof-workflow',
      'extended-srs://guides/mbt-trace-replay-and-driver-contract',
      'extended-srs://guides/quint-modeling',
      'extended-srs://guides/quint-negative-controls-and-types',
      'extended-srs://guides/verification-levels-and-quint-workflow',
    ]);

    for (const uri of uris) {
      const read = await client.readResource({ uri });
      assert.equal(read.contents.length, 1);
      assert.equal(read.contents[0].mimeType, 'text/markdown');
      assert.ok(read.contents[0].text.length > 100);
    }

    const mbtGuide = await client.readResource({
      uri: 'extended-srs://guides/mbt-trace-replay-and-driver-contract',
    });
    assert.match(mbtGuide.contents[0].text, /projectState/);
    assert.match(mbtGuide.contents[0].text, /control: true/);
    assert.match(mbtGuide.contents[0].text, /lane: "mbt"/);

    const leanGuide = await client.readResource({
      uri: 'extended-srs://guides/lean-proof-workflow',
    });
    assert.match(leanGuide.contents[0].text, /Veil/);
    assert.match(leanGuide.contents[0].text, /leanfran/);
    assert.match(leanGuide.contents[0].text, /Aeneas/);
    assert.match(leanGuide.contents[0].text, /control: true/);

    const e2eGuide = await client.readResource({
      uri: 'extended-srs://guides/e2e-and-brownfield-workflow',
    });
    assert.match(e2eGuide.contents[0].text, /Stage A/);
    assert.match(e2eGuide.contents[0].text, /Stage B/);
    assert.match(e2eGuide.contents[0].text, /e2e_channels/);
    await assert.rejects(
      () => client.readResource({ uri: 'extended-srs://guides/non-existent' }),
      /Unknown resource/,
    );
  });
});

test('get_verification_coverage and get_verification_gaps track acceptance_criteria across E2E targets and channels', async (t) => {
  const useCasesDoc = document({
    'use-cases': {
      list: [
        {
          uc_id: 'UC-001',
          name: 'Place Order',
          actors: ['Customer'],
          description: 'Customer places an order',
          acceptance_criteria: [
            {
              id: 'AC-UC001-01',
              scenario: 'Normal order',
              given: ['Stock is 10'],
              when: ['Customer orders 2'],
              then: ['Stock becomes 8'],
            },
          ],
        },
      ],
    },
  });

  const policyDoc = document({
    'verification-policy': {
      required_lanes: {
        acceptance_criteria: ['e2e'],
      },
      targets: [
        { id: 'legacy-app', language: 'typescript', e2e_channels: ['ui', 'api'] },
        { id: 'new-app', language: 'typescript', e2e_channels: ['ui', 'api'] },
      ],
    },
  });

  const manifestDoc = document({
    manifest: {
      ...manifest(['use-cases.md', 'verification-policy.md']),
      verification_evidence_dir: '.verification/evidence',
    },
  });

  const hashes = { 'use-cases.md': sha256(useCasesDoc) };
  const makeE2EOutcome = (target, channel, hashOverride) =>
    JSON.stringify({
      schema_version: '1.0',
      lane: 'e2e',
      target,
      channel,
      tool: { name: 'bdd-e2e-adapter', version: '1.0.0' },
      execution_mode: 'rerun',
      ran_at: '2026-12-11T00:00:00Z',
      artifact_hashes: hashOverride ?? hashes,
      outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false }],
    });

  const fx = await createSRSFixture({
    files: {
      'srs.md': manifestDoc,
      'use-cases.md': useCasesDoc,
      'verification-policy.md': policyDoc,
      '.verification/evidence/e2e-legacy-api.json': makeE2EOutcome('legacy-app', 'api'),
      '.verification/evidence/e2e-legacy-ui.json': makeE2EOutcome('legacy-app', 'ui'),
      '.verification/evidence/e2e-new-api.json': makeE2EOutcome('new-app', 'api'),
      '.verification/evidence/e2e-new-ui.json': makeE2EOutcome('new-app', 'ui', {
        'use-cases.md': 'sha256:stale',
      }),
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const cov = await call('get_verification_coverage', { lane: 'e2e' });
    assert.equal(cov.success, true);
    assert.equal(cov.result.cells.length, 4);
    assert.equal(cov.result.summary.verified_cells, 3);

    const gaps = await call('get_verification_gaps', { lane: 'e2e' });
    assert.equal(gaps.success, true);
    assert.equal(gaps.result.gaps.length, 1);
    assert.deepEqual(gaps.result.gaps[0], {
      ref: 'AC-UC001-01',
      kind: 'acceptance_criteria',
      lane: 'e2e',
      target: 'new-app',
      channel: 'ui',
      reason: 'stale',
    });
  });
});

test('record_verification validates and stores outcomes (inline and file_path) and reflects immediately in coverage and gaps', async (t) => {
  const useCasesDoc = document({
    'use-cases': {
      list: [
        {
          uc_id: 'UC-001',
          name: 'Place Order',
          actors: ['Customer'],
          description: 'Customer places an order',
          acceptance_criteria: [
            {
              id: 'AC-UC001-01',
              scenario: 'Normal order',
              given: ['Stock is 10'],
              when: ['Customer orders 2'],
              then: ['Stock becomes 8'],
            },
          ],
        },
      ],
    },
  });

  const policyDoc = document({
    'verification-policy': {
      required_lanes: {
        acceptance_criteria: ['e2e'],
      },
    },
  });

  const manifestDoc = document({
    manifest: {
      ...manifest(['use-cases.md', 'verification-policy.md']),
      verification_evidence_dir: '.verification/evidence',
    },
  });

  const hashes = { 'use-cases.md': sha256(useCasesDoc) };
  const fileOutcome = {
    schema_version: '1.0',
    lane: 'e2e',
    tool: { name: 'bdd-e2e-adapter', version: '1.0.0' },
    execution_mode: 'rerun',
    ran_at: '2026-12-11T01:00:00Z',
    artifact_hashes: hashes,
    outcomes: [
      { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
      { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
    ],
  };

  const fx = await createSRSFixture({
    files: {
      'srs.md': manifestDoc,
      'use-cases.md': useCasesDoc,
      'verification-policy.md': policyDoc,
      'tmp-outcome.json': JSON.stringify(fileOutcome, null, 2),
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const beforeGaps = await call('get_verification_gaps', {});
    assert.equal(beforeGaps.success, true);
    assert.equal(beforeGaps.result.gaps.length, 1);

    // Record via inline outcome
    const inlineOutcome = {
      ...fileOutcome,
      ran_at: '2026-12-11T00:30:00Z',
      outcomes: [{ ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false }],
    };
    const inlineRec = await call('record_verification', {
      outcome: inlineOutcome,
      filename: 'inline-e2e',
    });
    assert.equal(inlineRec.success, true);
    assert.equal(inlineRec.written_path, '.verification/evidence/inline-e2e.json');
    assert.deepEqual(JSON.parse(await fx.readFile(inlineRec.written_path)), inlineOutcome);
    assert.equal(inlineRec.file, inlineRec.written_path);
    assert.equal(inlineRec.lane, 'e2e');
    assert.equal(inlineRec.tool, 'bdd-e2e-adapter');
    assert.equal(inlineRec.outcome_count, 1);

    for (const invalid of [
      { ...inlineOutcome, unsupported_field: true },
      { ...inlineOutcome, tool: { ...inlineOutcome.tool, version: 12 } },
      { ...inlineOutcome, outcomes: [{ ...inlineOutcome.outcomes[0], scope: 'global' }] },
    ]) {
      const invalidResult = await call('record_verification', {
        outcome: invalid,
        filename: 'inline-e2e',
      });
      assert.equal(invalidResult.success, false);
      assert.match(invalidResult.error, /Invalid VerificationOutcome/);
      assert.deepEqual(JSON.parse(await fx.readFile(inlineRec.written_path)), inlineOutcome);
    }
    const extended = { ...inlineOutcome, 'x-run-id': 'run-1' };
    const extensionResult = await call('record_verification', {
      outcome: extended,
      filename: 'extended',
    });
    assert.equal(extensionResult.success, true);
    assert.deepEqual(JSON.parse(await fx.readFile(extensionResult.written_path)), extended);

    // Immediately reflected in get_verification_coverage and get_verification_gaps
    const afterInlineCov = await call('get_verification_coverage', {});
    assert.equal(afterInlineCov.success, true);
    assert.equal(afterInlineCov.result.summary.verified_cells, 1);
    assert.equal(afterInlineCov.result.summary.gap_count, 0);

    // Record via file_path (with negative control)
    const fileRec = await call('record_verification', {
      file_path: 'tmp-outcome.json',
    });
    assert.equal(fileRec.success, true);
    assert.equal(fileRec.written_path, fileRec.file);
    assert.deepEqual(JSON.parse(await fx.readFile(fileRec.written_path)), fileOutcome);
    assert.match(fileRec.file, /^\.verification\/evidence\/e2e-bdd-e2e-adapter-.*\.json$/);

    const afterFileGaps = await call('get_verification_gaps', {});
    assert.equal(afterFileGaps.success, true);
    assert.equal(afterFileGaps.result.gaps.length, 0);
    assert.equal(afterFileGaps.result.missing_negative_controls.length, 0);
  });
});

test('record_verification rejects path traversal, unsafe filenames, invalid outcomes, and missing evidence dir', async (t) => {
  const manifestDoc = document({
    manifest: {
      ...manifest([]),
      verification_evidence_dir: '.verification/evidence',
    },
  });
  const fx = await createSRSFixture({
    files: { 'srs.md': manifestDoc },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const missingInput = await call('record_verification', {});
    assert.equal(missingInput.success, false);
    assert.match(missingInput.error, /outcome or file_path/);

    const bothInputs = await call('record_verification', {
      outcome: {},
      file_path: 'missing.json',
    });
    assert.equal(bothInputs.success, false);
    assert.match(bothInputs.error, /not both/);

    const missingFile = await call('record_verification', { file_path: 'no-such.json' });
    assert.equal(missingFile.success, false);
    assert.match(missingFile.error, /not found/);

    const traversalFile = await call('record_verification', { file_path: '../outside.json' });
    assert.equal(traversalFile.success, false);
    assert.match(traversalFile.error, /Invalid or unsafe relative path/);

    const invalidOutcome = await call('record_verification', {
      outcome: { lane: '', outcomes: [] },
    });
    assert.equal(invalidOutcome.success, false);
    assert.match(invalidOutcome.error, /Invalid VerificationOutcome/);
    assert.ok(Array.isArray(invalidOutcome.diagnostics));

    const unsafeFilename = await call('record_verification', {
      outcome: {
        schema_version: '1.0',
        lane: 'e2e',
        tool: { name: 'bdd-e2e-adapter' },
        execution_mode: 'rerun',
        ran_at: '2026-12-11T01:00:00Z',
        artifact_hashes: { 'srs.md': 'sha256:abc' },
        outcomes: [{ ref: 'AC-1', result: 'passed', strength: 'check' }],
      },
      filename: '../escape.json',
    });
    assert.equal(unsafeFilename.success, false);
    assert.match(unsafeFilename.error, /Invalid or unsafe evidence filename/);
  });

  // Missing manifest.verification_evidence_dir
  const noDirFx = await createSRSFixture({
    files: { 'srs.md': document({ manifest: manifest([]) }) },
  });
  t.after(() => noDirFx.cleanup());
  await withMCP(noDirFx, async (call) => {
    const res = await call('record_verification', {
      outcome: {
        schema_version: '1.0',
        lane: 'e2e',
        tool: { name: 'bdd-e2e-adapter' },
        execution_mode: 'rerun',
        ran_at: '2026-12-11T01:00:00Z',
        artifact_hashes: { 'srs.md': 'sha256:abc' },
        outcomes: [{ ref: 'AC-1', result: 'passed', strength: 'check' }],
      },
    });
    assert.equal(res.success, false);
    assert.match(res.error, /verification_evidence_dir is not configured/);
  });
});

test('record_verification preserves existing data when the configured destination is unusable', async (t) => {
  const fx = await createSRSFixture({
    files: createVerificationProject({ evidenceDir: 'results/runs' }),
  });
  t.after(() => fx.cleanup());
  const outcome = {
    schema_version: '1.0',
    lane: 'model-check',
    tool: { name: 'quint' },
    execution_mode: 'rerun',
    ran_at: '2026-12-11T01:00:00Z',
    artifact_hashes: { 'srs.md': sha256(await fx.readFile('srs.md')) },
    outcomes: [{ ref: 'INV-ORD-001', result: 'passed', strength: 'bounded' }],
  };
  await withMCP(fx, async (call) => {
    await fx.writeFile('results', 'existing report');
    const occupiedDirectory = await call('record_verification', {
      outcome,
      filename: 'verified.json',
    });
    assert.equal(occupiedDirectory.success, false);
    assert.equal(await fx.readFile('results'), 'existing report');
    await fs.unlink(path.join(fx.specRoot, 'results'));
    const evidenceTarget = path.join(fx.specRoot, 'results/runs/verified.json');
    await fs.mkdir(evidenceTarget, { recursive: true });
    const occupiedFile = await call('record_verification', { outcome, filename: 'verified.json' });
    assert.equal(occupiedFile.success, false);
    assert.match(occupiedFile.error, /unsafe evidence target/);
    assert.deepEqual(await fs.readdir(evidenceTarget), []);
    await fs.rmdir(evidenceTarget);
    const saved = await call('record_verification', { outcome, filename: 'verified.json' });
    assert.equal(saved.success, true, saved.error);
    assert.deepEqual(JSON.parse(await fx.readFile(saved.written_path)), outcome);
  });
});

test('submit_for_review attaches verification summary and approval gates block until verification checks pass', async (t) => {
  const reqDoc = document({
    'functional-requirements': {
      requirements: [
        {
          req_id: 'FR-001',
          name: 'Order placement',
          description: 'Customer can place orders',
          priority: 'must',
          status: 'implemented',
        },
      ],
    },
  });

  const useCasesDoc = document({
    'use-cases': {
      list: [
        {
          uc_id: 'UC-001',
          name: 'Place Order',
          actors: ['Customer'],
          description: 'Customer places an order',
          acceptance_criteria: [
            {
              id: 'AC-UC001-01',
              scenario: 'Normal order',
              given: ['Stock is 10'],
              when: ['Customer orders 2'],
              then: ['Stock becomes 8'],
            },
          ],
        },
      ],
    },
  });

  const policyDoc = document({
    'verification-policy': {
      required_lanes: {
        acceptance_criteria: ['e2e'],
      },
    },
  });

  const workflowDoc = document({
    workflow: {
      config: {
        approval_gates: [
          {
            gate_id: 'verification-gate',
            gate_type: 'verification',
            required_for: ['implemented_to_verified'],
            automated_checks: ['verification_complete', 'no_stale_evidence', 'controls_passed'],
            blocking: true,
            on_approval_status_transition: 'verified',
          },
        ],
      },
    },
  });

  const manifestDoc = document({
    manifest: {
      ...manifest(['requirements.md', 'use-cases.md', 'verification-policy.md', 'workflow.md']),
      verification_evidence_dir: '.verification/evidence',
    },
  });

  const fx = await createSRSFixture({
    files: {
      'srs.md': manifestDoc,
      'requirements.md': reqDoc,
      'use-cases.md': useCasesDoc,
      'verification-policy.md': policyDoc,
      'workflow.md': workflowDoc,
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    // 1. submit_for_review attaches verification summary showing gap
    const sub = await call('submit_for_review', {
      element_id: 'FR-001',
      gate_type: 'verification',
      summary: 'Ready for verification gate',
    });
    assert.equal(sub.success, true, JSON.stringify(sub));
    assert.ok(sub.verification, 'verification summary should be attached');
    assert.equal(sub.verification.gaps.length, 1);
    assert.equal(sub.verification.checks.verification_complete, false);
    assert.equal(sub.verification.checks.controls_passed, false);

    // 2. approve_review is blocked even if caller tries to spoof checks
    const blocked = await call('approve_review', {
      element_id: 'FR-001',
      review_id: sub.review_id,
      checks: {
        verification_complete: true,
        no_stale_evidence: true,
        controls_passed: true,
      },
    });
    assert.equal(blocked.success, false);
    assert.match(blocked.error, /Required automated checks have not passed/);

    // 3. Record fresh evidence + passing negative control via record_verification
    const rec = await call('record_verification', {
      outcome: {
        schema_version: '1.0',
        lane: 'e2e',
        tool: { name: 'bdd-e2e-adapter', version: '1.0.0' },
        execution_mode: 'rerun',
        ran_at: '2026-12-11T02:00:00Z',
        artifact_hashes: { 'use-cases.md': sha256(useCasesDoc) },
        outcomes: [
          { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
          { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
        ],
      },
      filename: 'e2e-pass.json',
    });
    assert.equal(rec.success, true);

    // 4. approve_review now succeeds automatically and transitions FR-001 -> verified
    const approved = await call('approve_review', {
      element_id: 'FR-001',
      review_id: sub.review_id,
    });
    assert.equal(approved.success, true);
    assert.equal(approved.status, 'approved');
    assert.equal(approved.transition?.new_status, 'verified');

    // 5. If evidence becomes stale, set_element_status transition is also blocked
    const staleRec = await call('record_verification', {
      outcome: {
        schema_version: '1.0',
        lane: 'e2e',
        tool: { name: 'bdd-e2e-adapter', version: '1.0.0' },
        execution_mode: 'rerun',
        ran_at: '2026-12-11T03:00:00Z',
        artifact_hashes: { 'use-cases.md': 'sha256:stale-hash' },
        outcomes: [
          { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
          { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
        ],
      },
      filename: 'e2e-pass.json',
    });
    assert.equal(staleRec.success, true);
  });
});

test('get_verification_gaps and get_verification_coverage treat formal_models[].omits[] as not_applicable on model-check and lean-spec', async (t) => {
  const domainDoc = document({
    'domain-model': {
      aggregates: [
        {
          aggregate_id: 'inventory',
          name: 'Inventory',
          invariants: [
            { inv_id: 'INV-INV-001', rule: 'held <= onHand' },
            { inv_id: 'INV-INV-002', rule: 'at most one reservation per order' },
          ],
        },
      ],
      formal_models: [
        {
          id: 'fm-inv',
          language: 'quint',
          files: [{ path: 'quint/inv.qnt' }],
          formalizes: [
            {
              ref: 'INV-INV-001',
              as: 'invariant',
              definition: 'INV_INV_001',
              file: 'quint/inv.qnt',
            },
          ],
          omits: [{ ref: 'INV-INV-002', reason: 'Guaranteed by Map key structure' }],
        },
      ],
    },
  });

  const policyDoc = document({
    'verification-policy': {
      required_lanes: {
        invariant: ['model-check', 'lean-spec', 'lean-impl'],
      },
    },
  });

  const manifestDoc = document({
    manifest: {
      ...manifest(['domain.md', 'verification-policy.md']),
      verification_evidence_dir: '.verification/evidence',
    },
  });

  const fx = await createSRSFixture({
    files: {
      'srs.md': manifestDoc,
      'domain.md': domainDoc,
      'verification-policy.md': policyDoc,
      'quint/inv.qnt': 'module inv {\n  val INV_INV_001: bool = true\n}\n',
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const gapsRes = await call('get_verification_gaps', {});
    assert.equal(gapsRes.success, true, JSON.stringify(gapsRes));
    const gaps = gapsRes.result.gaps;
    assert.equal(
      gaps.some(
        (g) => g.ref === 'INV-INV-002' && (g.lane === 'model-check' || g.lane === 'lean-spec'),
      ),
      false,
    );
    assert.equal(
      gaps.some((g) => g.ref === 'INV-INV-002' && g.lane === 'lean-impl'),
      true,
    );
    assert.equal(gapsRes.result.not_applicable.length, 2);
    assert.equal(gapsRes.result.not_applicable[0].note, 'Guaranteed by Map key structure');

    const covRes = await call('get_verification_coverage', {});
    assert.equal(covRes.success, true, JSON.stringify(covRes));
    assert.equal(covRes.result.summary.not_applicable_cells, 2);
    const inv2Mc = covRes.result.cells.find(
      (c) => c.ref === 'INV-INV-002' && c.lane === 'model-check',
    );
    assert.equal(inv2Mc?.status, 'not_applicable');
    assert.equal(inv2Mc?.note, 'Guaranteed by Map key structure');
  });
});

test('submit_for_review and approve_review block controls_passed when any required property-lane pair lacks a negative control', async (t) => {
  const reqDoc = document({
    'functional-requirements': {
      requirements: [
        {
          req_id: 'FR-001',
          name: 'Create order',
          description: 'Customer can create an order',
          priority: 'must',
          status: 'implemented',
        },
      ],
    },
  });

  const useCasesDoc = document({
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
              given: ['valid input'],
              when: ['submit'],
              then: ['created'],
            },
            {
              id: 'AC-UC001-02',
              scenario: 'Duplicate',
              given: ['duplicate idempotency key'],
              when: ['submit'],
              then: ['rejected'],
            },
          ],
        },
      ],
    },
  });

  const policyDoc = document({
    'verification-policy': {
      required_lanes: {
        acceptance_criteria: ['e2e'],
      },
    },
  });

  const workflowDoc = document({
    workflow: {
      config: {
        approval_gates: [
          {
            gate_id: 'verification-gate',
            gate_type: 'verification',
            required_for: ['implemented_to_verified'],
            automated_checks: ['verification_complete', 'no_stale_evidence', 'controls_passed'],
            blocking: true,
            on_approval_status_transition: 'verified',
          },
        ],
      },
    },
  });

  const manifestDoc = document({
    manifest: {
      ...manifest(['requirements.md', 'use-cases.md', 'verification-policy.md', 'workflow.md']),
      verification_evidence_dir: '.verification/evidence',
    },
  });

  const fx = await createSRSFixture({
    files: {
      'srs.md': manifestDoc,
      'requirements.md': reqDoc,
      'use-cases.md': useCasesDoc,
      'verification-policy.md': policyDoc,
      'workflow.md': workflowDoc,
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    // Record passing normal evidence for both ACs, but negative control only for AC-UC001-01
    const partialRec = await call('record_verification', {
      outcome: {
        schema_version: '1.0',
        lane: 'e2e',
        tool: { name: 'bdd-e2e-adapter', version: '1.0.0' },
        execution_mode: 'rerun',
        ran_at: '2026-12-11T02:00:00Z',
        artifact_hashes: { 'use-cases.md': sha256(useCasesDoc) },
        outcomes: [
          { ref: 'AC-UC001-01', result: 'passed', strength: 'check', control: false },
          { ref: 'AC-UC001-02', result: 'passed', strength: 'check', control: false },
          { ref: 'AC-UC001-01', result: 'failed', strength: 'check', control: true },
        ],
      },
      filename: 'e2e-partial-controls.json',
    });
    assert.equal(partialRec.success, true);

    // submit_for_review reports missing_negative_control_count === 1 and controls_passed === false
    const sub = await call('submit_for_review', {
      element_id: 'FR-001',
      gate_type: 'verification',
      summary: 'Partial negative controls',
    });
    assert.equal(sub.success, true, JSON.stringify(sub));
    assert.equal(sub.verification.summary.missing_negative_control_count, 1);
    assert.deepEqual(sub.verification.missing_negative_controls, [
      { ref: 'AC-UC001-02', lane: 'e2e', status: 'verified' },
    ]);
    assert.deepEqual(sub.verification.checks, {
      verification_complete: true,
      no_stale_evidence: true,
      controls_passed: false,
    });

    // approve_review is blocked because controls_passed is false
    const blocked = await call('approve_review', {
      element_id: 'FR-001',
      review_id: sub.review_id,
    });
    assert.equal(blocked.success, false);
    assert.match(blocked.error, /Required automated checks have not passed/);

    // Record the missing negative control for AC-UC001-02
    const completeRec = await call('record_verification', {
      outcome: {
        schema_version: '1.0',
        lane: 'e2e',
        tool: { name: 'bdd-e2e-adapter', version: '1.0.0' },
        execution_mode: 'rerun',
        ran_at: '2026-12-11T02:05:00Z',
        artifact_hashes: { 'use-cases.md': sha256(useCasesDoc) },
        outcomes: [{ ref: 'AC-UC001-02', result: 'failed', strength: 'check', control: true }],
      },
      filename: 'e2e-ac2-control.json',
    });
    assert.equal(completeRec.success, true);

    // approve_review now passes and transitions FR-001 -> verified
    const approved = await call('approve_review', {
      element_id: 'FR-001',
      review_id: sub.review_id,
    });
    assert.equal(approved.success, true, JSON.stringify(approved));
    assert.equal(approved.status, 'approved');
    assert.equal(approved.transition?.new_status, 'verified');
  });
});

test('validate and inspect flag only the undeclared @srs-ref for a second definition', async (t) => {
  const ref = 'INV-ORD-001';
  const file = 'models/order.qnt';
  const extra = `  // @srs-ref ${ref}: Even total\n`;
  const model = VALID_QUINT_MODEL.replace(/}\s*$/, `${extra}  val isEven = total % 2 == 0\n}\n`);
  const fx = await createSRSFixture({
    files: { ...createVerificationProject(), [file]: model },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const validation = await call('validate_extended_srs');
    assert.equal(validation.success, true, JSON.stringify(validation));
    const { valid, diagnostics } = validation.result.formalModels;
    assert.equal(valid, true);
    assert.equal(diagnostics.length, 1);
    const [warning] = diagnostics;
    assert.equal(warning.code, 'FORMAL_MODEL_SRS_REF_UNDECLARED');
    assert.equal(warning.severity, 'warning');
    assert.equal(warning.ref, ref);
    assert.equal(warning.path, file);
    assert.match(warning.message, /isEven/);

    const trace = await call('inspect_formal_traceability', { ref });
    assert.equal(trace.success, true, JSON.stringify(trace));
    assert.deepEqual(trace.result.diagnostics, diagnostics);
    assert.deepEqual(
      trace.result.items.map(({ status, formal }) => [formal.definition, status]),
      [
        ['nonNegativeTotal', 'matched'],
        ['isEven', 'undeclared_in_srs'],
      ],
    );
    assert.equal(trace.result.summary.matched, 1);
    assert.equal(trace.result.summary.undeclared_in_srs, 1);
    assert.match(trace.result.items[1].formal.snippet, /val isEven = total % 2 == 0/);

    await fx.writeFile(file, model.replace(extra, ''));
    const clean = await call('validate_extended_srs');
    assert.deepEqual(clean.result.formalModels.diagnostics, []);
    const checked = await call('inspect_formal_traceability', { ref });
    assert.deepEqual(checked.result.diagnostics, []);
    assert.equal(checked.result.summary.total, 1);
    assert.equal(checked.result.summary.matched, 1);
    assert.equal(checked.result.items[0].formal.definition, 'nonNegativeTotal');
    assert.equal(checked.result.summary.undeclared_in_srs, 0);
  });
});

test('inspect_formal_traceability pairs SRS requirements with .qnt definitions and @srs-ref status', async (t) => {
  const fx = await createSRSFixture({
    files: {
      ...createVerificationProject(),
      'models/order.qnt': VALID_QUINT_MODEL,
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const res = await call('inspect_formal_traceability', { ref: 'INV-ORD-001' });
    assert.equal(res.success, true, JSON.stringify(res));
    assert.equal(res.result.summary.total, 1);
    assert.equal(res.result.summary.matched, 1);
    const item = res.result.items[0];
    assert.equal(item.status, 'matched');
    assert.equal(item.srs.id, 'INV-ORD-001');
    assert.equal(item.srs.description, 'Order total must never be negative');
    assert.equal(Object.hasOwn(item.srs, 'rule'), false);
    assert.equal(item.formal.file, 'models/order.qnt');
    assert.equal(item.formal.definition, 'nonNegativeTotal');
    assert.equal(item.formal.srs_refs[0].ref, 'INV-ORD-001');
    assert.match(item.formal.snippet, /val nonNegativeTotal = total >= 0/);
    assert.ok(Array.isArray(item.review_hints.checklist) && item.review_hints.checklist.length > 0);
  });
});

test('inspect_formal_traceability returns invariant text and rule alongside an incomplete formula', async (t) => {
  const counterRef = 'INV-COUNT-001';
  const counterFile = 'counter.qnt';
  const counterSpec = document({
    manifest: { ...manifest(['srs.md']), schema_version: '1.0.0' },
    'domain-model': {
      bounded_contexts: [
        {
          context_id: 'BC-COUNT',
          name: '件数',
          aggregates: [
            {
              name: 'Counter',
              root_entity: 'Counter',
              entities: [{ name: 'Counter', attributes: [] }],
              invariants: [
                {
                  inv_id: counterRef,
                  description: '件数は許容範囲に収まる',
                  rule: '0 <= n and n <= 10',
                },
              ],
            },
          ],
        },
      ],
      formal_models: [
        {
          id: 'fm-counter',
          name: '件数',
          language: 'quint',
          files: [{ path: counterFile }],
          formalizes: [
            { ref: counterRef, as: 'invariant', definition: 'inRange', file: counterFile },
          ],
        },
      ],
    },
  });

  const fx = await createSRSFixture({
    files: {
      'srs.md': counterSpec,
      [counterFile]: `module counter {
  var n: int
  // @srs-ref ${counterRef}: 件数の範囲
  val inRange = n >= 0
}`,
    },
  });
  t.after(() => fx.cleanup());

  await withMCP(fx, async (call) => {
    const trace = await call('inspect_formal_traceability', { ref: counterRef });
    assert.equal(trace.success, true, JSON.stringify(trace));
    const [item] = trace.result.items;
    assert.equal(item.status, 'matched');
    assert.equal(item.srs.description, '件数は許容範囲に収まる');
    assert.equal(item.srs.rule, '0 <= n and n <= 10');
    assert.equal(item.formal.snippet.trim(), 'val inRange = n >= 0');
  });
});
