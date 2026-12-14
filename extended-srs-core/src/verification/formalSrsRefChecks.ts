// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import {
  checkDefinitionExists,
  findFormalDefinition,
  parseSrsRefAnnotations,
  type FileSrsRefOccurrence,
} from './formalModelScanner';
import type {
  FormalDefinitionInfo,
  FormalModelLanguage,
  FormalModelMapping,
  FormalTraceabilityStatus,
  VerificationDiagnostic,
} from './types';

/** Without an explicit file, the first definition in model.files order wins. */
function resolveFormalDefinition(
  language: FormalModelLanguage,
  loadedModelFiles: ReadonlyMap<string, string>,
  definition: string,
  targetFile?: string,
): { file: string; def: FormalDefinitionInfo } | undefined {
  for (const [file, content] of loadedModelFiles) {
    if (targetFile && file !== targetFile) {
      continue;
    }
    const def = findFormalDefinition(language, content, definition);
    if (def) {
      return { file, def };
    }
  }
  return undefined;
}

/** Check that a Quint definition referenced by SRS formalizes has a matching @srs-ref comment. */
export function checkDefinitionSrsRef(
  loadedModelFiles: Map<string, string>,
  definition: string,
  targetFile: string | undefined,
  ref: string,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
): void {
  const resolved = resolveFormalDefinition('quint', loadedModelFiles, definition, targetFile);
  if (resolved) {
    checkResolvedSrsRef(resolved, ref, modelId, diagnostics);
  }
}

function checkResolvedSrsRef(
  { file: foundFile, def: foundDef }: { file: string; def: FormalDefinitionInfo },
  ref: string,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
): FormalTraceabilityStatus {
  if (foundDef.srs_refs.some((a) => a.ref === ref)) {
    return 'matched';
  }
  const missing = foundDef.srs_refs.length === 0;
  const actual = foundDef.srs_refs.map((a) => a.ref).join(', ');
  const location = `Definition "${foundDef.name}" for "${ref}" in "${foundFile}:${foundDef.line}"`;
  diagnostics.push({
    severity: 'warning',
    code: missing ? 'FORMAL_MODEL_MISSING_SRS_REF' : 'FORMAL_MODEL_SRS_REF_MISMATCH',
    message: missing
      ? `${location} is missing a preceding "// @srs-ref ${ref}: ..." comment`
      : `${location} has @srs-ref [${actual}] instead of "${ref}"`,
    path: foundFile,
    ref,
    model_id: modelId,
  });
  return missing ? 'missing_srs_ref' : 'srs_ref_mismatch';
}

function resolveFormalMapping(
  language: FormalModelLanguage,
  files: ReadonlyMap<string, string> | undefined,
  mapping: FormalModelMapping,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
): { file?: string; def?: FormalDefinitionInfo; status: FormalTraceabilityStatus } {
  const { file, definition } = mapping;
  if (!files || (file !== undefined && !files.has(file))) {
    return { file, status: 'file_unloaded' };
  }
  if (mapping.as === 'structure' && !definition) {
    return { file, status: 'matched' };
  }
  const resolved = definition && resolveFormalDefinition(language, files, definition, file);
  if (!resolved) {
    return { file, status: 'definition_not_found' };
  }
  const status =
    language === 'quint'
      ? checkResolvedSrsRef(resolved, mapping.ref, modelId, diagnostics)
      : 'matched';
  return { ...resolved, status };
}

/** Retain the ID-only contract for callers without formalizes mappings. */
export function checkFileSrsRefAnnotations(
  loadedModelFiles: Map<string, string>,
  knownIds: Set<string>,
  formalizedRefsInModel: Set<string>,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
): void {
  collectSrsRefIssues(
    loadedModelFiles,
    knownIds,
    (_, occ) => formalizedRefsInModel.has(occ.ref),
    modelId,
    diagnostics,
  );
}

interface SrsRefIssue extends FileSrsRefOccurrence {
  file: string;
  content: string;
  status: 'unknown_srs_id' | 'undeclared_in_srs';
}

function collectSrsRefIssues(
  loadedModelFiles: ReadonlyMap<string, string>,
  knownIds: ReadonlySet<string>,
  isDeclared: (file: string, occurrence: FileSrsRefOccurrence) => boolean,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
): SrsRefIssue[] {
  const issues: SrsRefIssue[] = [];
  for (const [fPath, content] of loadedModelFiles.entries()) {
    for (const occ of parseSrsRefAnnotations('quint', content)) {
      const declared = isDeclared(fPath, occ);
      const unknown = knownIds.size > 0 && !knownIds.has(occ.ref);
      if (unknown) {
        diagnostics.push({
          severity: 'warning',
          code: 'FORMAL_MODEL_SRS_REF_UNKNOWN_ID',
          message: `@srs-ref "${occ.ref}" in "${fPath}:${occ.line}" does not match any known SRS ID`,
          path: fPath,
          ref: occ.ref,
          model_id: modelId,
        });
      } else if (!declared) {
        const location = occ.definition ? ` on definition "${occ.definition}"` : '';
        diagnostics.push({
          severity: 'warning',
          code: 'FORMAL_MODEL_SRS_REF_UNDECLARED',
          message: `@srs-ref "${occ.ref}"${location} in "${fPath}:${occ.line}" is not declared in formalizes of model "${modelId}"`,
          path: fPath,
          ref: occ.ref,
          model_id: modelId,
        });
      }
      if (!declared) {
        issues.push({
          ...occ,
          file: fPath,
          content,
          status: unknown ? 'unknown_srs_id' : 'undeclared_in_srs',
        });
      }
    }
  }
  return issues;
}

function formalMappingKey(ref: string, file?: string, definition?: string): string {
  return JSON.stringify([ref, file, definition]);
}

export function scanFormalMappings(
  language: FormalModelLanguage | undefined,
  files: Map<string, string> | undefined,
  declarations: ReadonlyArray<FormalModelMapping & { entryPath: string }>,
  knownIds: ReadonlySet<string>,
  modelId: string,
  diagnostics: VerificationDiagnostic[],
) {
  const mappings: Array<FormalModelMapping & ReturnType<typeof resolveFormalMapping>> = [];
  const mappingKeys = new Set<string>();
  for (const { entryPath, ...mapping } of declarations) {
    const { ref, file, definition } = mapping;
    const resolved = language
      ? resolveFormalMapping(language, files, mapping, modelId, diagnostics)
      : undefined;
    if (resolved) {
      mappings.push({ ...mapping, ...resolved });
    }
    const key = formalMappingKey(ref, resolved?.file ?? file, definition);
    if (mappingKeys.has(key)) {
      diagnostics.push({
        severity: 'warning',
        code: 'FORMAL_MODEL_DUPLICATE_REF',
        message: `Duplicate formalizes mapping for "${ref}" (${definition ?? mapping.as}) in model "${modelId}"`,
        path: entryPath,
        ref,
        model_id: modelId,
      });
    }
    mappingKeys.add(key);
    if (definition && language && files?.size && !resolved?.def) {
      checkDefinitionExists(
        language,
        files,
        definition,
        file,
        ref,
        modelId,
        entryPath,
        diagnostics,
      );
    }
  }
  const issues =
    language === 'quint' && files
      ? collectSrsRefIssues(
          files,
          knownIds,
          (file, occ) =>
            occ.definition !== undefined &&
            mappingKeys.has(formalMappingKey(occ.ref, file, occ.definition)),
          modelId,
          diagnostics,
        )
      : [];
  return { mappings, issues };
}

/** Collect fallback descriptions for SRS elements outside derived verification properties (FR, NFR, UC). */
export function collectFallbackElementDescriptions(
  srs: unknown,
): Map<string, { description: string; source: string }> {
  const map = new Map<string, { description: string; source: string }>();
  if (!srs || typeof srs !== 'object' || Array.isArray(srs)) {
    return map;
  }
  const root = srs as Record<string, unknown>;
  const sections: Array<[string, string[]]> = [
    ['functional-requirements', ['req_id', 'id']],
    ['non-functional-requirements', ['req_id', 'nfr_id', 'id']],
    ['use-cases', ['uc_id', 'id']],
  ];
  for (const [sectionKey, idKeys] of sections) {
    const sec = root[sectionKey];
    if (!sec || typeof sec !== 'object' || Array.isArray(sec)) {
      continue;
    }
    const secObj = sec as Record<string, unknown>;
    const lists = [secObj.list, secObj.requirements, secObj.use_cases].filter(Array.isArray);
    for (const items of lists) {
      for (const item of items as unknown[]) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          continue;
        }
        const rec = item as Record<string, unknown>;
        const id = idKeys
          .map((k) => rec[k])
          .find((v): v is string => typeof v === 'string' && v.trim().length > 0);
        if (!id) {
          continue;
        }
        const desc = [rec.description, rec.name, rec.title]
          .find((v): v is string => typeof v === 'string' && v.trim().length > 0)
          ?.trim();
        if (desc && !map.has(id)) {
          map.set(id, { description: desc, source: sectionKey });
        }
      }
    }
  }
  return map;
}
