// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import outcomeSchema from '../../schema/schemas/verification-outcome-schema.json';
import policySchema from '../../schema/schemas/verification-policy-schema.json';
import type { VerificationDiagnostic, VerificationPolicy } from './types';

const outcomeAjv = new Ajv({ strict: false, allErrors: true, ownProperties: true });
addFormats(outcomeAjv);
const matchesOutcomeSchema = outcomeAjv.compile(outcomeSchema);

const policyAjv = new Ajv({ strict: false, allErrors: true, ownProperties: true });
const matchesE2E = policyAjv.compile<NonNullable<VerificationPolicy['e2e']>>(
  policySchema.properties.e2e,
);

function validateE2ESuites(e2e: unknown): VerificationDiagnostic[] {
  const path = 'verification-policy.e2e';
  if (!matchesE2E(e2e)) {
    return [
      {
        severity: 'error',
        code: 'POLICY_INVALID_E2E',
        path,
        message: policyAjv.errorsText(matchesE2E.errors, { dataVar: path }),
      },
    ];
  }
  const ids = new Set<string>();
  const diagnostics: VerificationDiagnostic[] = [];
  for (const [i, suite] of e2e.suites.entries()) {
    if (ids.has(suite.id)) {
      diagnostics.push({
        severity: 'error',
        code: 'POLICY_DUPLICATE_E2E_SUITE',
        path: path + '.suites[' + i + '].id',
        message: 'Duplicate E2E suite ID: ' + suite.id,
      });
    }
    ids.add(suite.id);
  }
  return diagnostics;
}

const VALID_RESULTS = new Set<string>([
  'proved',
  'passed',
  'failed',
  'inconclusive',
  'error',
  'not_run',
  'not_applicable',
]);

const VALID_STRENGTHS = new Set<string>(['proof', 'exhaustive', 'bounded', 'sampling', 'check']);

const VALID_EXECUTION_MODES = new Set<string>(['rerun', 'historical', 'transcribed']);

const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function validateRequiredLanes(
  requiredLanes: unknown,
  diagnostics: VerificationDiagnostic[],
): void {
  if (!isRecord(requiredLanes)) {
    diagnostics.push({
      severity: 'error',
      code: 'POLICY_INVALID_REQUIRED_LANES',
      message: 'required_lanes must be an object mapping property kinds to lane arrays',
      path: 'verification-policy.required_lanes',
    });
    return;
  }
  for (const [kind, lanes] of Object.entries(requiredLanes)) {
    if (!Array.isArray(lanes) || lanes.some((l) => !asNonEmptyString(l))) {
      diagnostics.push({
        severity: 'error',
        code: 'POLICY_INVALID_LANE_LIST',
        message: `required_lanes.${kind} must be an array of non-empty strings`,
        path: `verification-policy.required_lanes.${kind}`,
      });
    }
  }
}

function validateModelCheckPolicy(
  modelCheck: unknown,
  diagnostics: VerificationDiagnostic[],
): void {
  if (!isRecord(modelCheck)) {
    diagnostics.push({
      severity: 'error',
      code: 'POLICY_INVALID_MODEL_CHECK',
      message: 'model_check must be an object',
      path: 'verification-policy.model_check',
    });
    return;
  }
  if (modelCheck.profiles === undefined) {
    return;
  }
  if (!Array.isArray(modelCheck.profiles)) {
    diagnostics.push({
      severity: 'error',
      code: 'POLICY_INVALID_PROFILES',
      message: 'model_check.profiles must be an array',
      path: 'verification-policy.model_check.profiles',
    });
    return;
  }
  for (let i = 0; i < modelCheck.profiles.length; i += 1) {
    const p = modelCheck.profiles[i];
    if (
      !isRecord(p) ||
      !asNonEmptyString(p.name) ||
      !isRecord(p.bounds) ||
      Object.keys(p.bounds).length === 0
    ) {
      diagnostics.push({
        severity: 'error',
        code: 'POLICY_INVALID_PROFILE',
        message: `model_check.profiles[${i}] requires name and non-empty bounds object`,
        path: `verification-policy.model_check.profiles[${i}]`,
      });
    }
  }
}

function validateTargetsPolicy(targets: unknown, diagnostics: VerificationDiagnostic[]): void {
  if (!Array.isArray(targets)) {
    diagnostics.push({
      severity: 'error',
      code: 'POLICY_INVALID_TARGETS',
      message: 'targets must be an array',
      path: 'verification-policy.targets',
    });
    return;
  }
  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i];
    if (!isRecord(t) || !asNonEmptyString(t.id) || !asNonEmptyString(t.language)) {
      diagnostics.push({
        severity: 'error',
        code: 'POLICY_INVALID_TARGET',
        message: `targets[${i}] requires non-empty id and language`,
        path: `verification-policy.targets[${i}]`,
      });
    }
  }
}

/** Validate a VerificationPolicy object against the verification-policy schema rules. */
export function validateVerificationPolicy(policy: unknown): VerificationDiagnostic[] {
  const diagnostics: VerificationDiagnostic[] = [];
  if (!isRecord(policy)) {
    diagnostics.push({
      severity: 'error',
      code: 'POLICY_INVALID',
      message: 'verification-policy must be an object',
      path: 'verification-policy',
    });
    return diagnostics;
  }
  if (policy.required_lanes !== undefined) {
    validateRequiredLanes(policy.required_lanes, diagnostics);
  }
  if (policy.model_check !== undefined) {
    validateModelCheckPolicy(policy.model_check, diagnostics);
  }
  if (policy.targets !== undefined) {
    validateTargetsPolicy(policy.targets, diagnostics);
  }
  if (policy.e2e !== undefined) {
    diagnostics.push(...validateE2ESuites(policy.e2e));
  }
  return diagnostics;
}

function validateOutcomeEntries(
  entries: unknown,
  basePath: string,
  lane: string | undefined,
  diagnostics: VerificationDiagnostic[],
): void {
  if (!Array.isArray(entries)) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_INVALID_ENTRIES',
      message: `${basePath}.outcomes must be an array`,
      path: `${basePath}.outcomes`,
      lane,
    });
    return;
  }
  for (let j = 0; j < entries.length; j += 1) {
    const entry = entries[j];
    const entryPath = `${basePath}.outcomes[${j}]`;
    if (!isRecord(entry)) {
      diagnostics.push({
        severity: 'error',
        code: 'OUTCOME_ENTRY_INVALID',
        message: `${entryPath} must be an object`,
        path: entryPath,
        lane,
      });
      continue;
    }
    const ref = asNonEmptyString(entry.ref);
    if (!ref) {
      diagnostics.push({
        severity: 'error',
        code: 'OUTCOME_ENTRY_MISSING_REF',
        message: `${entryPath}.ref must be a non-empty string`,
        path: `${entryPath}.ref`,
        lane,
      });
    }
    if (typeof entry.result !== 'string' || !VALID_RESULTS.has(entry.result)) {
      diagnostics.push({
        severity: 'error',
        code: 'OUTCOME_ENTRY_INVALID_RESULT',
        message: `${entryPath}.result has invalid value "${String(entry.result)}"`,
        path: `${entryPath}.result`,
        ref,
        lane,
      });
    }
    if (typeof entry.strength !== 'string' || !VALID_STRENGTHS.has(entry.strength)) {
      diagnostics.push({
        severity: 'error',
        code: 'OUTCOME_ENTRY_INVALID_STRENGTH',
        message: `${entryPath}.strength has invalid value "${String(entry.strength)}"`,
        path: `${entryPath}.strength`,
        ref,
        lane,
      });
    }
    if (entry.control !== undefined && typeof entry.control !== 'boolean') {
      diagnostics.push({
        severity: 'error',
        code: 'OUTCOME_ENTRY_INVALID_CONTROL',
        message: `${entryPath}.control must be a boolean`,
        path: `${entryPath}.control`,
        ref,
        lane,
      });
    }
  }
}

function validateArtifactHashes(
  artifactHashes: unknown,
  basePath: string,
  lane: string | undefined,
  diagnostics: VerificationDiagnostic[],
): void {
  if (!isRecord(artifactHashes)) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_INVALID_ARTIFACT_HASHES',
      message: `${basePath}.artifact_hashes must be an object`,
      path: `${basePath}.artifact_hashes`,
      lane,
    });
    return;
  }
  for (const [k, v] of Object.entries(artifactHashes)) {
    if (!asNonEmptyString(v)) {
      diagnostics.push({
        severity: 'error',
        code: 'OUTCOME_INVALID_HASH_VALUE',
        message: `${basePath}.artifact_hashes["${k}"] must be a non-empty string`,
        path: `${basePath}.artifact_hashes.${k}`,
        lane,
      });
    }
  }
}

/** Validate a single VerificationOutcome document against the verification-outcome schema rules. */
function validateOutcomeFields(outcome: unknown, index: number): VerificationDiagnostic[] {
  const diagnostics: VerificationDiagnostic[] = [];
  const basePath = `outcomes[${index}]`;
  if (!isRecord(outcome)) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_INVALID',
      message: `${basePath} must be an object`,
      path: basePath,
    });
    return diagnostics;
  }

  if (!asNonEmptyString(outcome.schema_version)) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_MISSING_SCHEMA_VERSION',
      message: `${basePath}.schema_version must be a non-empty string`,
      path: `${basePath}.schema_version`,
    });
  }

  const lane = asNonEmptyString(outcome.lane);
  if (!lane) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_MISSING_LANE',
      message: `${basePath}.lane must be a non-empty string`,
      path: `${basePath}.lane`,
    });
  }

  if (!isRecord(outcome.tool) || !asNonEmptyString(outcome.tool.name)) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_INVALID_TOOL',
      message: `${basePath}.tool.name must be a non-empty string`,
      path: `${basePath}.tool`,
      lane,
    });
  }

  if (
    typeof outcome.execution_mode !== 'string' ||
    !VALID_EXECUTION_MODES.has(outcome.execution_mode)
  ) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_INVALID_EXECUTION_MODE',
      message: `${basePath}.execution_mode must be rerun, historical, or transcribed`,
      path: `${basePath}.execution_mode`,
      lane,
    });
  }

  if (
    typeof outcome.ran_at !== 'string' ||
    !ISO_DATE_TIME_RE.test(outcome.ran_at) ||
    Number.isNaN(Date.parse(outcome.ran_at))
  ) {
    diagnostics.push({
      severity: 'error',
      code: 'OUTCOME_INVALID_RAN_AT',
      message: `${basePath}.ran_at must be a valid ISO 8601 date-time string`,
      path: `${basePath}.ran_at`,
      lane,
    });
  }

  validateArtifactHashes(outcome.artifact_hashes, basePath, lane, diagnostics);
  validateOutcomeEntries(outcome.outcomes, basePath, lane, diagnostics);
  return diagnostics;
}

export function validateVerificationOutcome(outcome: unknown, index = 0): VerificationDiagnostic[] {
  const diagnostics = validateOutcomeFields(outcome, index);
  if (diagnostics.some((entry) => entry.severity === 'error') || matchesOutcomeSchema(outcome)) {
    return diagnostics;
  }
  const basePath = `outcomes[${index}]`;
  const errors = matchesOutcomeSchema.errors;
  const lane = isRecord(outcome) ? asNonEmptyString(outcome.lane) : undefined;
  if (!errors?.length) {
    return [
      ...diagnostics,
      {
        severity: 'error',
        code: 'OUTCOME_SCHEMA_VIOLATION',
        message: 'Outcome does not satisfy the published schema',
        path: basePath,
        lane,
      },
    ];
  }
  return [
    ...diagnostics,
    ...errors.map((error) => ({
      severity: 'error' as const,
      code: 'OUTCOME_SCHEMA_VIOLATION',
      message: outcomeAjv.errorsText([error], { dataVar: basePath }),
      path: basePath + error.instancePath,
      lane,
    })),
  ];
}
