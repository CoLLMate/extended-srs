// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type {
  FormalDefinitionInfo,
  FormalModelLanguage,
  FormalSrsRefAnnotation,
  VerificationDiagnostic,
} from './types';

const SRS_REF_COMMENT_RE = /^\s*\/\/\/?\s*@srs-ref\s+([A-Za-z0-9][A-Za-z0-9._-]*)(?:\s*:\s*(.*))?$/;
const QUINT_DEF_LINE_RE =
  /^(\s*)(?:(pure)\s+)?(val|def|action|temporal|run|var|const|type|assume)\s+([A-Za-z_][A-Za-z0-9_]*)\b/;
const TLA_DEF_LINE_RE = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^)]*\))?\s*==/;

const TLA_STANDARD_MODULES = new Set<string>([
  'Naturals',
  'Integers',
  'Reals',
  'Sequences',
  'FiniteSets',
  'Bags',
  'TLC',
  'Randomization',
  'Json',
  'IOUtils',
  'CommunityModules',
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function resolveRelativePath(baseFile: string, relativeTarget: string): string {
  const baseParts = baseFile.split('/');
  baseParts.pop();
  for (const part of relativeTarget.split('/')) {
    if (part === '' || part === '.') {
      continue;
    }
    if (part === '..') {
      baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return baseParts.join('/');
}

/** Approximate check for a Quint or TLA+ module declaration. */
export function hasModuleDeclaration(language: FormalModelLanguage, content: string): boolean {
  if (language === 'quint') {
    return /^\s*module\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/m.test(content);
  }
  return /^-{4,}\s*MODULE\s+[A-Za-z_][A-Za-z0-9_]*\s*-{4,}/m.test(content);
}

/** Approximate check for a Quint or TLA+ definition name. */
export function hasDefinitionName(
  language: FormalModelLanguage,
  content: string,
  defName: string,
): boolean {
  const escaped = escapeRegExp(defName);
  if (language === 'quint') {
    const pattern = new RegExp(
      `\\b(?:pure\\s+)?(?:val|def|action|temporal|run|var|const|type|assume)\\s+${escaped}\\b`,
    );
    return pattern.test(content);
  }
  const pattern = new RegExp(`^\\s*${escaped}\\s*(?:\\([^)]*\\))?\\s*==`, 'm');
  return pattern.test(content);
}

/** Approximate extraction of local module import paths from Quint or TLA+ source text. */
export function extractLocalImports(
  language: FormalModelLanguage,
  filePath: string,
  content: string,
): string[] {
  const targets: string[] = [];
  if (language === 'quint') {
    const re = /\bfrom\s+["']([^"']+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const raw = match[1];
      if (!raw.startsWith('.')) {
        continue;
      }
      const withExt = raw.endsWith('.qnt') ? raw : `${raw}.qnt`;
      targets.push(resolveRelativePath(filePath, withExt));
    }
  } else {
    const re = /^\s*EXTENDS\s+([^\n]+)/gm;
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const names = match[1]
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !TLA_STANDARD_MODULES.has(s));
      for (const modName of names) {
        targets.push(resolveRelativePath(filePath, `${modName}.tla`));
      }
    }
  }
  return targets;
}

/** Check whether a definition name exists in the targeted or loaded model files. */
export function checkDefinitionExists(
  language: FormalModelLanguage,
  loadedModelFiles: Map<string, string>,
  definition: string,
  targetFile: string | undefined,
  ref: string,
  modelId: string,
  entryPath: string,
  diagnostics: VerificationDiagnostic[],
): void {
  if (targetFile) {
    const content = loadedModelFiles.get(targetFile);
    if (content === undefined) {
      diagnostics.push({
        severity: 'error',
        code: 'FORMAL_MODEL_DEFINITION_FILE_MISSING',
        message: `Mapping file "${targetFile}" for "${ref}" is not among loaded files of "${modelId}"`,
        path: `${entryPath}.file`,
        ref,
        model_id: modelId,
      });
    } else if (!hasDefinitionName(language, content, definition)) {
      diagnostics.push({
        severity: 'warning',
        code: 'FORMAL_MODEL_DEFINITION_NOT_FOUND',
        message: `Definition "${definition}" for "${ref}" not found in "${targetFile}"`,
        path: targetFile,
        ref,
        model_id: modelId,
      });
    }
    return;
  }
  const found = Array.from(loadedModelFiles.values()).some((content) =>
    hasDefinitionName(language, content, definition),
  );
  if (!found) {
    diagnostics.push({
      severity: 'warning',
      code: 'FORMAL_MODEL_DEFINITION_NOT_FOUND',
      message: `Definition "${definition}" for "${ref}" not found in loaded files of "${modelId}"`,
      path: entryPath,
      ref,
      model_id: modelId,
    });
  }
}

export interface FileSrsRefOccurrence extends FormalSrsRefAnnotation {
  definition?: string;
}

function collectPrecedingSrsRefs(lines: string[], defLineIdx: number): FormalSrsRefAnnotation[] {
  const refs: FormalSrsRefAnnotation[] = [];
  for (let i = defLineIdx - 1; i >= 0; i -= 1) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith('//')) {
      break;
    }
    const match = SRS_REF_COMMENT_RE.exec(lines[i]);
    if (match) {
      refs.push({
        ref: match[1],
        summary: (match[2] ?? '').trim(),
        line: i + 1,
      });
    }
  }
  refs.reverse();
  return refs;
}

function countDelimiterDelta(line: string): number {
  let delta = 0;
  let inString = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inString) {
      if (ch === '\\' && i + 1 < line.length) {
        i += 1;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') {
      break;
    }
    if (ch === '{' || ch === '(' || ch === '[') {
      delta += 1;
    } else if (ch === '}' || ch === ')' || ch === ']') {
      delta -= 1;
    }
  }
  return delta;
}

function extractDefinitionSnippet(
  language: FormalModelLanguage,
  lines: string[],
  maskedLines: string[],
  startIdx: number,
  baseIndent: number,
): { endLine: number; snippet: string } {
  const collected: string[] = [lines[startIdx]];
  let depth = countDelimiterDelta(maskedLines[startIdx]);

  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i];
    const masked = maskedLines[i];
    const trimmed = line.trim();
    const maskedTrimmed = masked.trim();
    if (trimmed.length === 0) {
      if (depth <= 0) {
        break;
      }
      collected.push(line);
      continue;
    }
    const indent = line.length - line.trimStart().length;
    if (depth <= 0) {
      if (language === 'quint') {
        if (maskedTrimmed === '}' && indent < baseIndent) {
          break;
        }
        if (indent <= baseIndent && (QUINT_DEF_LINE_RE.test(masked) || trimmed.startsWith('//'))) {
          break;
        }
      } else if (TLA_DEF_LINE_RE.test(masked) || /^={4,}/.test(maskedTrimmed)) {
        break;
      }
    }
    collected.push(line);
    depth += countDelimiterDelta(masked);
  }

  while (collected.length > 1 && collected[collected.length - 1].trim().length === 0) {
    collected.pop();
  }

  return {
    endLine: startIdx + collected.length,
    snippet: collected.join('\n'),
  };
}

function maskComments(lines: string[], language: FormalModelLanguage): string[] {
  const isQuint = language === 'quint';
  const openA = isQuint ? '/' : '(';
  const openB = '*';
  const closeA = '*';
  const closeB = isQuint ? '/' : ')';
  const lineA = isQuint ? '/' : '\\';
  const lineB = isQuint ? '/' : '*';
  let depth = 0;

  return lines.map((line) => {
    let out = '';
    let i = 0;
    let inString = false;
    while (i < line.length) {
      if (depth > 0) {
        if (!isQuint && line[i] === openA && line[i + 1] === openB) {
          depth += 1;
          out += '  ';
          i += 2;
        } else if (line[i] === closeA && line[i + 1] === closeB) {
          depth -= 1;
          out += '  ';
          i += 2;
        } else {
          out += ' ';
          i += 1;
        }
      } else if (inString) {
        const ch = line[i];
        out += ch;
        if (ch === '\\' && i + 1 < line.length) {
          out += line[i + 1];
          i += 2;
          continue;
        }
        if (ch === '"') {
          inString = false;
        }
        i += 1;
      } else if (line[i] === '"') {
        inString = true;
        out += '"';
        i += 1;
      } else if (line[i] === lineA && line[i + 1] === lineB) {
        out += isQuint ? line.slice(i) : ' '.repeat(line.length - i);
        break;
      } else if (line[i] === openA && line[i + 1] === openB) {
        depth += 1;
        out += '  ';
        i += 2;
      } else {
        out += line[i];
        i += 1;
      }
    }
    return out;
  });
}

/** Parse formal model definitions (with line numbers, snippets, and preceding @srs-ref comments). */
export function parseFormalDefinitions(
  language: FormalModelLanguage,
  content: string,
): FormalDefinitionInfo[] {
  const lines = content.split(/\r?\n/);
  const maskedLines = maskComments(lines, language);
  const defs: FormalDefinitionInfo[] = [];
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = maskedLines[i];
    if (language === 'quint') {
      const currentDepth = braceDepth;
      braceDepth += countDelimiterDelta(line);
      if (currentDepth !== 1) {
        continue;
      }
      const match = QUINT_DEF_LINE_RE.exec(line);
      if (!match) {
        continue;
      }
      const indent = match[1].length;
      const kind = match[2] ? `${match[2]} ${match[3]}` : match[3];
      const name = match[4];
      const srsRefs = collectPrecedingSrsRefs(maskedLines, i);
      const { endLine, snippet } = extractDefinitionSnippet(
        language,
        lines,
        maskedLines,
        i,
        indent,
      );
      defs.push({
        name,
        kind,
        line: i + 1,
        end_line: endLine,
        snippet,
        srs_refs: srsRefs,
      });
    } else {
      const match = TLA_DEF_LINE_RE.exec(line);
      if (!match) {
        continue;
      }
      const indent = match[1].length;
      const name = match[2];
      const { endLine, snippet } = extractDefinitionSnippet(
        language,
        lines,
        maskedLines,
        i,
        indent,
      );
      defs.push({
        name,
        kind: 'operator',
        line: i + 1,
        end_line: endLine,
        snippet,
        srs_refs: [],
      });
    }
  }

  return defs;
}

/** Find a specific definition by name in a formal model file. */
export function findFormalDefinition(
  language: FormalModelLanguage,
  content: string,
  defName: string,
): FormalDefinitionInfo | undefined {
  return parseFormalDefinitions(language, content).find((d) => d.name === defName);
}

/** Extract all `// @srs-ref <SRS-ID>: <summary>` annotations from a Quint file. */
export function parseSrsRefAnnotations(
  language: FormalModelLanguage,
  content: string,
): FileSrsRefOccurrence[] {
  if (language !== 'quint') {
    return [];
  }
  const maskedLines = maskComments(content.split(/\r?\n/), language);
  const defs = parseFormalDefinitions(language, content);
  const lineToDef = new Map<number, string>();
  for (const def of defs) {
    for (const ref of def.srs_refs) {
      lineToDef.set(ref.line, def.name);
    }
  }

  const occurrences: FileSrsRefOccurrence[] = [];
  for (let i = 0; i < maskedLines.length; i += 1) {
    const match = SRS_REF_COMMENT_RE.exec(maskedLines[i]);
    if (!match) {
      continue;
    }
    const lineNo = i + 1;
    const defName = lineToDef.get(lineNo);
    occurrences.push({
      ref: match[1],
      summary: (match[2] ?? '').trim(),
      line: lineNo,
      ...(defName ? { definition: defName } : {}),
    });
  }
  return occurrences;
}
