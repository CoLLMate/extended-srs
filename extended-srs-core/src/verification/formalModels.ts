// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { hasOwn } from '../safeKeys';
import { extractLocalImports, hasModuleDeclaration } from './formalModelScanner';
import { scanFormalMappings } from './formalSrsRefChecks';
import { evaluateFormalCoverage } from './kernel';
import { normalizeSrsForVerification } from './normalize';
import { deriveVerificationProperties } from './properties';
import type {
  DerivedProperty,
  FormalCoverageStatus,
  FormalModelAnalysisResult,
  FormalModelLanguage,
  FormalModelMapping,
  FormalModelMappingAs,
  FormalModelPropertyCoverage,
  NormalizedSrsForVerification,
  VerificationDiagnostic,
} from './types';

const SAFE_MODEL_PATH_RE = /^(?![/\\])(?!.*\.\.).+\.(qnt|tla)$/;
const VALID_LANGUAGES = new Set<string>(['quint', 'tlaplus']);
const VALID_MAPPING_AS = new Set<string>(['invariant', 'temporal', 'assumption', 'structure']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

interface RefTracker {
  hasFullFormalize: boolean;
  hasPartialFormalize: boolean;
  hasOmitWithReason: boolean;
  models: Set<string>;
  omitReasons: string[];
}

function ensureTracker(map: Map<string, RefTracker>, ref: string): RefTracker {
  let tracker = map.get(ref);
  if (!tracker) {
    tracker = {
      hasFullFormalize: false,
      hasPartialFormalize: false,
      hasOmitWithReason: false,
      models: new Set<string>(),
      omitReasons: [],
    };
    map.set(ref, tracker);
  }
  return tracker;
}

function checkKnownRef(
  knownIds: Set<string>,
  ref: string,
  section: string,
  entryPath: string,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
): void {
  if (knownIds.size > 0 && !knownIds.has(ref)) {
    diagnostics.push({
      severity: 'error',
      code: 'FORMAL_MODEL_UNKNOWN_REF',
      message: `${section} ref "${ref}" does not match any known SRS ID`,
      path: `${entryPath}.ref`,
      ref,
      model_id: modelId,
    });
  }
}

/**
 * Static analysis of `domain-model.formal_models[]`:
 * - Schema structure, SRS ID referential integrity, duplicates & contradictions
 * - Pure approximate scanning of caller-provided `fileContents` (no Node.js I/O)
 * - Per-property formal model coverage summary
 */
export function analyzeFormalModels(
  srs: unknown,
  fileContents?: Record<string, string>,
): FormalModelAnalysisResult {
  return scanFormalModels(srs, fileContents).analysis;
}

type ScannedModel = ReturnType<typeof scanFormalMappings> & {
  id: string;
  language: FormalModelLanguage;
};

export function scanFormalModels(
  srs: unknown,
  fileContents?: Record<string, string>,
): {
  analysis: FormalModelAnalysisResult;
  models: ScannedModel[];
  normalized: NormalizedSrsForVerification;
  derivedProps: DerivedProperty[];
} {
  const models: ScannedModel[] = [];
  const diagnostics: VerificationDiagnostic[] = [];
  const filesLoaded: string[] = [];
  const filesUnloaded: string[] = [];
  const normalized = normalizeSrsForVerification(srs);
  const knownIds = normalized.knownIds;
  const derivedProps = deriveVerificationProperties(srs);
  const refTrackers = new Map<string, RefTracker>();

  for (const prop of derivedProps) {
    ensureTracker(refTrackers, prop.id);
  }

  const formalModels = normalized.rawFormalModels;
  const seenModelIds = new Set<string>();

  for (let mIdx = 0; mIdx < formalModels.length; mIdx += 1) {
    const rawModel = formalModels[mIdx];
    const modelPath = `domain-model.formal_models[${mIdx}]`;
    if (!isRecord(rawModel)) {
      diagnostics.push({
        severity: 'error',
        code: 'FORMAL_MODEL_INVALID',
        message: 'formal_models entry must be an object',
        path: modelPath,
      });
      continue;
    }

    const modelId = asNonEmptyString(rawModel.id) ?? `#${mIdx}`;
    if (!asNonEmptyString(rawModel.id)) {
      diagnostics.push({
        severity: 'error',
        code: 'FORMAL_MODEL_MISSING_ID',
        message: 'formal_models entry is missing a non-empty id',
        path: `${modelPath}.id`,
      });
    } else if (seenModelIds.has(modelId)) {
      diagnostics.push({
        severity: 'error',
        code: 'FORMAL_MODEL_DUPLICATE_ID',
        message: `Duplicate formal model id: ${modelId}`,
        path: `${modelPath}.id`,
        model_id: modelId,
      });
    } else {
      seenModelIds.add(modelId);
    }

    const language =
      typeof rawModel.language === 'string' && VALID_LANGUAGES.has(rawModel.language)
        ? (rawModel.language as FormalModelLanguage)
        : undefined;
    if (!language) {
      diagnostics.push({
        severity: 'error',
        code: 'FORMAL_MODEL_INVALID_LANGUAGE',
        message: `formal_models[${mIdx}].language must be "quint" or "tlaplus"`,
        path: `${modelPath}.language`,
        model_id: modelId,
      });
    }

    const rawFiles = Array.isArray(rawModel.files) ? rawModel.files : [];
    if (rawFiles.length === 0) {
      diagnostics.push({
        severity: 'error',
        code: 'FORMAL_MODEL_NO_FILES',
        message: `Formal model "${modelId}" must declare at least one file`,
        path: `${modelPath}.files`,
        model_id: modelId,
      });
    }

    const declaredFilePaths: string[] = [];
    const loadedModelFiles = new Map<string, string>();

    for (let fIdx = 0; fIdx < rawFiles.length; fIdx += 1) {
      const f = rawFiles[fIdx];
      const fPath = isRecord(f) ? asNonEmptyString(f.path) : undefined;
      if (!fPath || !SAFE_MODEL_PATH_RE.test(fPath)) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_INVALID_FILE_PATH',
          message: `Invalid formal model file path at ${modelPath}.files[${fIdx}]`,
          path: `${modelPath}.files[${fIdx}].path`,
          model_id: modelId,
        });
        continue;
      }
      declaredFilePaths.push(fPath);

      if (fileContents === undefined) {
        filesUnloaded.push(fPath);
        diagnostics.push({
          severity: 'info',
          code: 'FORMAL_MODEL_FILE_UNLOADED',
          message: `File content not provided for "${fPath}"; skipped content scan`,
          path: fPath,
          model_id: modelId,
        });
      } else if (!hasOwn(fileContents, fPath)) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_FILE_MISSING',
          message: `Declared formal model file not found in provided fileContents: "${fPath}"`,
          path: fPath,
          model_id: modelId,
        });
      } else {
        const content = fileContents[fPath];
        filesLoaded.push(fPath);
        loadedModelFiles.set(fPath, content);
        if (language && !hasModuleDeclaration(language, content)) {
          diagnostics.push({
            severity: 'warning',
            code: 'FORMAL_MODEL_NO_MODULE_DECL',
            message: `No ${language} module declaration detected in "${fPath}"`,
            path: fPath,
            model_id: modelId,
          });
        }
      }
    }

    if (language && fileContents !== undefined) {
      const declaredSet = new Set(declaredFilePaths);
      for (const [fPath, content] of loadedModelFiles.entries()) {
        for (const importedPath of extractLocalImports(language, fPath, content)) {
          if (!declaredSet.has(importedPath) && !hasOwn(fileContents, importedPath)) {
            diagnostics.push({
              severity: 'warning',
              code: 'FORMAL_MODEL_UNRESOLVED_IMPORT',
              message: `Imported local module "${importedPath}" from "${fPath}" is not declared or loaded`,
              path: fPath,
              model_id: modelId,
            });
          }
        }
      }
    }

    const fullFormalizedRefsInModel = new Set<string>();
    const declarations: Array<FormalModelMapping & { entryPath: string }> = [];
    const rawFormalizes = Array.isArray(rawModel.formalizes) ? rawModel.formalizes : [];

    for (let j = 0; j < rawFormalizes.length; j += 1) {
      const entry = rawFormalizes[j];
      const entryPath = `${modelPath}.formalizes[${j}]`;
      if (!isRecord(entry)) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_INVALID_MAPPING',
          message: 'formalizes entry must be an object',
          path: entryPath,
          model_id: modelId,
        });
        continue;
      }

      const ref = asNonEmptyString(entry.ref);
      const asVal =
        typeof entry.as === 'string' && VALID_MAPPING_AS.has(entry.as)
          ? (entry.as as FormalModelMappingAs)
          : undefined;
      const definition = asNonEmptyString(entry.definition);
      const targetFile = asNonEmptyString(entry.file);
      const partial = entry.partial === true;

      if (!ref || !asVal) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_INVALID_MAPPING',
          message: 'formalizes entry requires valid ref and as',
          path: entryPath,
          model_id: modelId,
        });
        continue;
      }

      if (asVal !== 'structure' && !definition) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_MISSING_DEFINITION',
          message: `formalizes entry for "${ref}" with as="${asVal}" requires definition`,
          path: `${entryPath}.definition`,
          ref,
          model_id: modelId,
        });
      }

      checkKnownRef(knownIds, ref, 'formalizes', entryPath, modelId, diagnostics);

      const tracker = ensureTracker(refTrackers, ref);
      tracker.models.add(modelId);
      if (partial) {
        tracker.hasPartialFormalize = true;
      } else {
        tracker.hasFullFormalize = true;
        fullFormalizedRefsInModel.add(ref);
      }

      declarations.push({
        entryPath,
        ref,
        as: asVal,
        definition,
        file: targetFile,
        partial,
        note: typeof entry.note === 'string' ? entry.note : undefined,
      });
    }

    const links = scanFormalMappings(
      language,
      fileContents === undefined ? undefined : loadedModelFiles,
      declarations,
      knownIds,
      modelId,
      diagnostics,
    );
    if (language) {
      models.push({ id: modelId, language, ...links });
    }

    const seenOmitRefs = new Set<string>();
    const rawOmits = Array.isArray(rawModel.omits) ? rawModel.omits : [];
    for (let k = 0; k < rawOmits.length; k += 1) {
      const omit = rawOmits[k];
      const omitPath = `${modelPath}.omits[${k}]`;
      if (!isRecord(omit)) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_INVALID_OMIT',
          message: 'omits entry must be an object',
          path: omitPath,
          model_id: modelId,
        });
        continue;
      }
      const ref = asNonEmptyString(omit.ref);
      const reason = asNonEmptyString(omit.reason);
      if (!ref || !reason) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_INVALID_OMIT',
          message: 'omits entry requires non-empty ref and reason',
          path: omitPath,
          model_id: modelId,
        });
        continue;
      }

      checkKnownRef(knownIds, ref, 'omits', omitPath, modelId, diagnostics);

      if (seenOmitRefs.has(ref)) {
        diagnostics.push({
          severity: 'warning',
          code: 'FORMAL_MODEL_DUPLICATE_REF',
          message: `Duplicate omits entry for "${ref}" in model "${modelId}"`,
          path: omitPath,
          ref,
          model_id: modelId,
        });
      } else {
        seenOmitRefs.add(ref);
      }

      if (fullFormalizedRefsInModel.has(ref)) {
        diagnostics.push({
          severity: 'error',
          code: 'FORMAL_MODEL_CONTRADICTION',
          message: `Property "${ref}" is both fully formalized and omitted in model "${modelId}"`,
          path: omitPath,
          ref,
          model_id: modelId,
        });
      }

      const tracker = ensureTracker(refTrackers, ref);
      tracker.hasOmitWithReason = true;
      tracker.omitReasons.push(reason);
    }
  }

  const coverage: FormalModelPropertyCoverage[] = Array.from(refTrackers.entries()).map(
    ([ref, tracker]) => ({
      ref,
      status: evaluateFormalCoverage(
        tracker.hasFullFormalize,
        tracker.hasPartialFormalize,
        tracker.hasOmitWithReason,
      ) as FormalCoverageStatus,
      models: Array.from(tracker.models),
      omit_reasons: tracker.omitReasons,
    }),
  );

  const analysis: FormalModelAnalysisResult = {
    valid: !diagnostics.some((d) => d.severity === 'error'),
    diagnostics,
    coverage,
    files_loaded: filesLoaded,
    files_unloaded: filesUnloaded,
  };
  return { analysis, models, normalized, derivedProps };
}
