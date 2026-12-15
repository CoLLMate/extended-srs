// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import {
  analyzeFormalModels,
  normalizeSrsForVerification,
  validateVerificationPolicy,
} from 'extended-srs-core/verification';
import { readDocuments } from '../io/documentStorage.js';
import { aggregateDocuments } from '../io/project.js';
import {
  hasFormalModels,
  loadFormalModelFiles,
  resolveSafePath,
} from '../io/verificationStorage.js';

async function checkSuiteFiles(projectPath: string, srs: unknown) {
  const e2e = normalizeSrsForVerification(srs).verificationPolicy?.e2e;
  if (e2e === undefined) {
    return [];
  }
  const diagnostics = validateVerificationPolicy({ e2e });
  if (diagnostics.length === 0) {
    for (const [i, suite] of e2e.suites.entries()) {
      for (const field of ['index', 'operations'] as const) {
        const resolved = await resolveSafePath(projectPath, suite[field]);
        if (resolved.status !== 'ok' || !resolved.isFile) {
          diagnostics.push({
            severity: 'error',
            code: 'E2E_FILE_UNAVAILABLE',
            path: 'verification-policy.e2e.suites[' + i + '].' + field,
            message: 'Missing or unsafe E2E file: ' + suite[field],
          });
        }
      }
    }
  }
  return diagnostics.map((d) => ({
    level: 'error',
    message: d.message,
    path: 'srs.md',
    field: d.path,
  }));
}

async function analyzeProjectFormalModels(projectPath: string, srs: unknown) {
  if (!hasFormalModels(srs)) {
    return undefined;
  }
  const loaded = await loadFormalModelFiles(projectPath, srs);
  const analysis = analyzeFormalModels(srs, loaded.fileContents);
  return {
    valid: analysis.valid && !loaded.diagnostics.some((d) => d.severity === 'error'),
    diagnostics: [...loaded.diagnostics, ...analysis.diagnostics],
    coverage: analysis.coverage,
    files_loaded: analysis.files_loaded,
    files_unloaded: analysis.files_unloaded,
  };
}

export async function handleValidate(projectPath: string, args: { include_files?: boolean }) {
  // Scan for .md files
  const snapshot = await readDocuments(projectPath);
  const files = snapshot.documents;

  if (files.length === 0) {
    return {
      success: false,
      error: 'No .md files found in project directory',
    };
  }

  const project = await aggregateDocuments(snapshot);
  const result = project.aggregate;
  const formalModelsResult = await analyzeProjectFormalModels(projectPath, result.srs);
  const suiteErrors = await checkSuiteFiles(projectPath, result.srs);

  const base = {
    isComplete: result.validation.isComplete && suiteErrors.length === 0,
    errors: [
      ...suiteErrors,
      ...result.validation.errors.map((e) => ({
        level: e.level,
        message: e.message,
        path: e.path,
        field: e.field,
        line: e.line,
        column: e.column,
      })),
    ],
    warnings: result.validation.warnings.map((w) => ({
      level: w.level,
      message: w.message,
      path: w.path,
      field: w.field,
      line: w.line,
      column: w.column,
    })),
    conflicts: result.validation.conflicts,
    missingFields: result.validation.missingFields,
    fileCount: files.length,
    srsStructure: {
      hasManifest: project.metadata.hasManifest,
      hasProjectOverview: project.metadata.hasProjectOverview,
      hasSystemArchitecture: project.metadata.hasSystemArchitecture,
      hasFunctionalRequirements: project.metadata.hasFunctionalRequirements,
      hasNonFunctionalRequirements: project.metadata.hasNonFunctionalRequirements,
      hasUseCases: project.metadata.hasUseCases,
      hasDomainModel: project.metadata.hasDomainModel,
      hasConstraints: project.metadata.hasConstraints,
      hasDevelopmentImplementation: project.metadata.hasDevelopmentImplementation,
    },
    ...(formalModelsResult ? { formalModels: formalModelsResult } : {}),
  };

  return {
    success: true,
    result:
      args.include_files === true
        ? {
            ...base,
            files: files.map((f) => ({
              path: f.path,
              name: f.name,
              size: f.size,
              modified: f.modified,
            })),
          }
        : base,
  };
}
