// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { FormalModelDefinition, FormalModelMappingAs } from 'extended-srs-core/verification';
import type {
  QuintDefinitionInfo,
  QuintDefinitionKind,
  SyntaxCheckDiagnostic,
  SyntaxCheckResult,
} from './types.ts';

const DEFINITION_PATTERN =
  /^\s*(?:pure\s+)?(val|def|action|temporal|run|var|const|type|assume|module)\s+([A-Za-z_][A-Za-z0-9_]*)\b/;

/** Extract top-level / module-level Quint definition declarations from source text. */
export function scanQuintDefinitions(file: string, content: string): QuintDefinitionInfo[] {
  const defs: QuintDefinitionInfo[] = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const match = DEFINITION_PATTERN.exec(lines[i]);
    if (match) {
      defs.push({
        kind: match[1] as QuintDefinitionKind,
        name: match[2],
        file,
        line: i + 1,
      });
    }
  }
  return defs;
}

/** Check whether a Quint definition kind is compatible with `formalizes[].as`. */
export function isKindCompatibleWithAs(
  expectedAs: FormalModelMappingAs,
  actualKind: QuintDefinitionKind,
): boolean {
  switch (expectedAs) {
    case 'invariant':
      return actualKind === 'val' || actualKind === 'def';
    case 'temporal':
      return actualKind === 'temporal';
    case 'assumption':
      return (
        actualKind === 'assume' ||
        actualKind === 'val' ||
        actualKind === 'def' ||
        actualKind === 'temporal'
      );
    case 'structure':
      return true;
  }
}

/**
 * Verify that every `formalizes[]` entry in the Quint formal models points to an existing
 * Quint definition whose syntactic kind matches `formalizes[].as`.
 */
export async function checkFormalModelSyntax(
  projectRoot: string,
  formalModels: readonly FormalModelDefinition[],
): Promise<SyntaxCheckResult> {
  const diagnostics: SyntaxCheckDiagnostic[] = [];
  const definitionsByFile: Record<string, QuintDefinitionInfo[]> = {};

  for (const model of formalModels) {
    const modelFiles = model.files.map((f) => f.path);
    for (const relPath of modelFiles) {
      if (definitionsByFile[relPath]) {
        continue;
      }
      const fullPath = path.join(projectRoot, relPath);
      try {
        const content = await fs.readFile(fullPath, 'utf8');
        definitionsByFile[relPath] = scanQuintDefinitions(relPath, content);
      } catch {
        diagnostics.push({
          severity: 'error',
          code: 'QUINT_FILE_MISSING',
          modelId: model.id,
          ref: '',
          expectedAs: 'structure',
          file: relPath,
          message: `Quint model file "${relPath}" referenced by "${model.id}" does not exist`,
        });
      }
    }

    for (const mapping of model.formalizes ?? []) {
      if (!mapping.definition) {
        if (mapping.as !== 'structure') {
          diagnostics.push({
            severity: 'warning',
            code: 'QUINT_MAPPING_NO_DEFINITION',
            modelId: model.id,
            ref: mapping.ref,
            expectedAs: mapping.as,
            file: mapping.file,
            message: `Mapping for "${mapping.ref}" (as: ${mapping.as}) in "${model.id}" omits a definition name`,
          });
        }
        continue;
      }

      const candidateFiles = mapping.file ? [mapping.file] : modelFiles;
      let matched: QuintDefinitionInfo | undefined;
      for (const candidateFile of candidateFiles) {
        const defs = definitionsByFile[candidateFile] ?? [];
        const found = defs.find((d) => d.name === mapping.definition);
        if (found) {
          matched = found;
          break;
        }
      }

      if (!matched) {
        diagnostics.push({
          severity: 'error',
          code: 'QUINT_DEFINITION_MISSING',
          modelId: model.id,
          ref: mapping.ref,
          expectedAs: mapping.as,
          definition: mapping.definition,
          file: mapping.file,
          message: `Definition "${mapping.definition}" for "${mapping.ref}" not found in model "${model.id}"`,
        });
        continue;
      }

      if (!isKindCompatibleWithAs(mapping.as, matched.kind)) {
        diagnostics.push({
          severity: 'error',
          code: 'QUINT_KIND_MISMATCH',
          modelId: model.id,
          ref: mapping.ref,
          expectedAs: mapping.as,
          definition: mapping.definition,
          actualKind: matched.kind,
          file: matched.file,
          message: `Definition "${mapping.definition}" for "${mapping.ref}" is declared as "${matched.kind}" in "${matched.file}", which is incompatible with formalizes[].as="${mapping.as}"`,
        });
      }
    }
  }

  return {
    valid: !diagnostics.some((d) => d.severity === 'error'),
    diagnostics,
    definitionsByFile,
  };
}
