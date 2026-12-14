// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import {
  analyzeFormalModels,
  computeVerificationChecks,
  evaluateVerification,
  inspectFormalTraceability,
  validateVerificationOutcome,
  VERIFICATION_AUTOMATED_CHECKS,
  type FormalModelAnalysisResult,
  type VerificationDiagnostic,
  type VerificationEvaluationResult,
} from 'extended-srs-core/verification';
import { readDocuments } from '../io/documentStorage.js';
import { aggregateDocuments, aggregateSRS } from '../io/project.js';
import {
  getVerificationEvidenceDir,
  hasFormalModels,
  hasVerificationPolicy,
  loadFormalModelFiles,
  loadVerificationEvidence,
} from '../io/verificationStorage.js';
import {
  readSafeVerificationOutcomeFile,
  writeVerificationOutcome,
} from '../io/verificationEvidenceWriter.js';
import { commitFile } from '../io/git.js';
import { withMutation } from '../io/mutation.js';
import type { StoragePath } from '../io/storageRoot.js';

const VERIFICATION_CHECK_SET = new Set<string>(VERIFICATION_AUTOMATED_CHECKS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function workflowUsesVerificationChecks(srs: unknown): boolean {
  if (!isRecord(srs) || !isRecord(srs.workflow) || !isRecord(srs.workflow.config)) {
    return false;
  }
  const gates = srs.workflow.config.approval_gates;
  if (!Array.isArray(gates)) {
    return false;
  }
  return gates.some(
    (gate) =>
      isRecord(gate) &&
      Array.isArray(gate.automated_checks) &&
      gate.automated_checks.some(
        (check) => typeof check === 'string' && VERIFICATION_CHECK_SET.has(check),
      ),
  );
}

export async function evaluateProjectVerification(
  projectPath: StoragePath,
  srs: unknown,
): Promise<{
  hasVerification: boolean;
  evaluation: VerificationEvaluationResult;
  checks: Record<string, boolean>;
}> {
  const loadedEvidence = await loadVerificationEvidence(projectPath, srs);
  const hasVerification =
    hasVerificationPolicy(srs) || hasFormalModels(srs) || loadedEvidence.outcomes.length > 0;
  const evaluation = evaluateVerification(srs, loadedEvidence.outcomes, {
    currentHashes: loadedEvidence.currentHashes,
  });
  return {
    hasVerification,
    evaluation,
    checks: computeVerificationChecks(evaluation),
  };
}

export function hasAnyVerificationConfig(srs: unknown): boolean {
  return (
    hasVerificationPolicy(srs) || hasFormalModels(srs) || Boolean(getVerificationEvidenceDir(srs))
  );
}

interface VerificationState {
  formalAnalysis: FormalModelAnalysisResult;
  evaluation: VerificationEvaluationResult;
  evidenceFiles: string[];
  evidenceDir?: string;
  diagnostics: VerificationDiagnostic[];
}

async function computeVerificationState(projectPath: string): Promise<VerificationState> {
  const snapshot = await readDocuments(projectPath);
  if (snapshot.documents.length === 0) {
    throw new Error('No .md files found in project directory');
  }

  const project = await aggregateDocuments(snapshot);
  const srs = project.aggregate.srs;

  const [loadedModels, loadedEvidence] = await Promise.all([
    loadFormalModelFiles(projectPath, srs),
    loadVerificationEvidence(projectPath, srs),
  ]);

  const formalAnalysis = analyzeFormalModels(srs, loadedModels.fileContents);
  const evaluation = evaluateVerification(srs, loadedEvidence.outcomes, {
    currentHashes: loadedEvidence.currentHashes,
  });

  const diagnostics: VerificationDiagnostic[] = [
    ...loadedModels.diagnostics,
    ...formalAnalysis.diagnostics,
    ...loadedEvidence.diagnostics,
    ...evaluation.diagnostics,
  ];

  return {
    formalAnalysis,
    evaluation,
    evidenceFiles: loadedEvidence.filesRead,
    evidenceDir: loadedEvidence.evidenceDir,
    diagnostics,
  };
}

export async function handleGetVerificationGaps(projectPath: string, args: { lane?: string }) {
  const state = await computeVerificationState(projectPath);
  const laneFilter = typeof args.lane === 'string' && args.lane.length > 0 ? args.lane : undefined;

  const cells = laneFilter
    ? state.evaluation.cells.filter((c) => c.lane === laneFilter)
    : state.evaluation.cells;
  const gaps = laneFilter
    ? state.evaluation.gaps.filter((g) => g.lane === laneFilter)
    : state.evaluation.gaps;
  const notApplicable = cells.filter((c) => c.status === 'not_applicable');
  const staleOutcomes = state.evaluation.freshness.filter(
    (f) => f.stale && (!laneFilter || f.lane === laneFilter),
  );
  const controls = laneFilter
    ? state.evaluation.controls.filter((c) => c.lane === laneFilter)
    : state.evaluation.controls;
  const failedOrStaleControls = controls.filter((c) => c.status !== 'passed');
  const missingNegativeControls = laneFilter
    ? state.evaluation.missing_negative_controls.filter((m) => m.lane === laneFilter)
    : state.evaluation.missing_negative_controls;
  const formalModelGaps = state.formalAnalysis.coverage.filter((c) => c.status !== 'formalized');

  return {
    success: true,
    result: {
      gaps,
      not_applicable: notApplicable,
      stale_outcomes: staleOutcomes,
      missing_negative_controls: missingNegativeControls,
      failed_or_stale_controls: failedOrStaleControls,
      formal_model_gaps: formalModelGaps,
      diagnostics: state.diagnostics,
      summary: {
        gap_count: gaps.length,
        not_applicable_count: notApplicable.length,
        stale_outcome_count: staleOutcomes.length,
        missing_negative_control_count: missingNegativeControls.length,
        failed_or_stale_control_count: failedOrStaleControls.length,
        formal_model_gap_count: formalModelGaps.length,
        diagnostic_error_count: state.diagnostics.filter((d) => d.severity === 'error').length,
      },
    },
  };
}

export async function handleGetVerificationCoverage(projectPath: string, args: { lane?: string }) {
  const state = await computeVerificationState(projectPath);
  const laneFilter = typeof args.lane === 'string' && args.lane.length > 0 ? args.lane : undefined;

  const cells = laneFilter
    ? state.evaluation.cells.filter((c) => c.lane === laneFilter)
    : state.evaluation.cells;
  const freshness = laneFilter
    ? state.evaluation.freshness.filter((f) => f.lane === laneFilter)
    : state.evaluation.freshness;
  const controls = laneFilter
    ? state.evaluation.controls.filter((c) => c.lane === laneFilter)
    : state.evaluation.controls;

  const formalCoverage = state.formalAnalysis.coverage;
  const formalModelSummary = {
    total_properties: formalCoverage.length,
    formalized: formalCoverage.filter((c) => c.status === 'formalized').length,
    partial: formalCoverage.filter((c) => c.status === 'partial').length,
    omitted: formalCoverage.filter((c) => c.status === 'omitted').length,
    uncovered: formalCoverage.filter((c) => c.status === 'uncovered').length,
    contradictory: formalCoverage.filter((c) => c.status === 'contradictory').length,
    files_loaded: state.formalAnalysis.files_loaded.length,
    files_unloaded: state.formalAnalysis.files_unloaded.length,
  };

  return {
    success: true,
    result: {
      summary: {
        ...state.evaluation.summary,
        formal_model: formalModelSummary,
      },
      formal_model_coverage: formalCoverage,
      cells,
      freshness,
      controls,
      evidence_dir: state.evidenceDir ?? null,
      evidence_files: state.evidenceFiles,
      diagnostics: state.diagnostics,
    },
  };
}

export async function handleRecordVerification(
  projectPath: string,
  args: { outcome?: unknown; file_path?: string; filename?: string },
) {
  const hasOutcome = args.outcome !== undefined;
  const hasFilePath = typeof args.file_path === 'string' && args.file_path.trim().length > 0;
  if (!hasOutcome && !hasFilePath) {
    return {
      success: false,
      error: 'Either outcome or file_path is required for record_verification',
    };
  }
  if (hasOutcome && hasFilePath) {
    return {
      success: false,
      error: 'Provide either outcome or file_path, not both',
    };
  }

  return withMutation(projectPath, async (root) => {
    const rawOutcome = hasFilePath
      ? await readSafeVerificationOutcomeFile(root, args.file_path!)
      : args.outcome;

    const diagnostics = validateVerificationOutcome(rawOutcome, 0);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      return {
        success: false,
        error: `Invalid VerificationOutcome: ${errors.map((e) => e.message).join('; ')}`,
        diagnostics,
      };
    }

    const outcome = rawOutcome as Record<string, unknown>;
    const srs = (await aggregateSRS(root)).srs;
    const { relPath } = await writeVerificationOutcome(
      root,
      srs,
      outcome,
      errors.length,
      args.filename,
    );
    const lane = String(outcome.lane);
    const toolName = isRecord(outcome.tool) ? String(outcome.tool.name) : 'unknown';
    const outcomeCount = Array.isArray(outcome.outcomes) ? outcome.outcomes.length : 0;
    const commitSha = commitFile(
      root,
      relPath,
      `verification: record ${lane} outcome (${toolName})`,
    );

    return {
      success: true,
      written_path: relPath,
      file: relPath,
      lane,
      tool: toolName,
      outcome_count: outcomeCount,
      commit_sha: commitSha,
    };
  });
}

export async function handleInspectFormalTraceability(
  projectPath: string,
  args: { model_id?: string; ref?: string; file?: string },
) {
  const snapshot = await readDocuments(projectPath);
  if (snapshot.documents.length === 0) {
    throw new Error('No .md files found in project directory');
  }

  const project = await aggregateDocuments(snapshot);
  const srs = project.aggregate.srs;

  const [loadedModels, loadedEvidence] = await Promise.all([
    loadFormalModelFiles(projectPath, srs),
    loadVerificationEvidence(projectPath, srs),
  ]);

  const evaluation = evaluateVerification(srs, loadedEvidence.outcomes, {
    currentHashes: loadedEvidence.currentHashes,
  });

  const modelId =
    typeof args.model_id === 'string' && args.model_id.trim().length > 0
      ? args.model_id.trim()
      : undefined;
  const ref =
    typeof args.ref === 'string' && args.ref.trim().length > 0 ? args.ref.trim() : undefined;
  const file =
    typeof args.file === 'string' && args.file.trim().length > 0 ? args.file.trim() : undefined;

  const traceability = inspectFormalTraceability(srs, loadedModels.fileContents, {
    modelId,
    ref,
    file,
    evaluation,
  });

  return {
    success: true,
    result: {
      ...traceability,
      diagnostics: [
        ...loadedModels.diagnostics,
        ...traceability.diagnostics,
        ...loadedEvidence.diagnostics,
        ...evaluation.diagnostics,
      ],
    },
  };
}
