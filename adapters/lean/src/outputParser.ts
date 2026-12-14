// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ProofOutputCheckResult } from './types.ts';

/**
 * Strip Lean 4 line comments (`-- ...`) and nested block comments (`/- ... -/`)
 * so that `sorry` / `axiom` mentions in doc comments do not trigger false positives.
 */
export function stripLeanComments(source: string): string {
  let out = '';
  let i = 0;
  let blockDepth = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (blockDepth === 0 && ch === '-' && next === '-') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '-') {
      blockDepth += 1;
      i += 2;
      continue;
    }

    if (blockDepth > 0 && ch === '-' && next === '/') {
      blockDepth -= 1;
      i += 2;
      continue;
    }

    if (blockDepth === 0) {
      out += ch;
    }
    i += 1;
  }

  return out;
}

export interface LeanSourceCheatScan {
  hasSorry: boolean;
  hasCustomAxiom: boolean;
  diagnostics: string[];
}

/**
 * Scan Lean source code for `sorry`, `admit`, or custom `axiom` declarations.
 */
export function scanLeanSourceForCheats(source: string): LeanSourceCheatScan {
  const cleaned = stripLeanComments(source);
  const diagnostics: string[] = [];

  const hasSorry = /\b(?:sorry|admit)\b/.test(cleaned);
  if (hasSorry) {
    diagnostics.push('Lean proof source contains `sorry` or `admit`.');
  }

  const hasCustomAxiom = /^\s*(?:private\s+|protected\s+)?axiom\s+\S+/m.test(cleaned);
  if (hasCustomAxiom) {
    diagnostics.push('Lean proof source declares a custom `axiom`.');
  }

  return { hasSorry, hasCustomAxiom, diagnostics };
}

function scanOutputForCheats(output: string): {
  hasSorry: boolean;
  hasCustomAxiom: boolean;
  diagnostics: string[];
} {
  const diagnostics: string[] = [];
  const hasSorry =
    /declaration uses 'sorry'/i.test(output) ||
    /\bwarning:.*sorry\b/i.test(output) ||
    /\bsorryAx\b/.test(output);
  if (hasSorry) {
    diagnostics.push('Proof output reports usage of `sorry`.');
  }

  const hasCustomAxiom = /\bcustom axiom\b/i.test(output);
  if (hasCustomAxiom) {
    diagnostics.push('Proof output reports a custom axiom.');
  }

  return { hasSorry, hasCustomAxiom, diagnostics };
}

function combineCheatScans(
  output: string,
  proofSource?: string,
): { hasSorry: boolean; hasCustomAxiom: boolean; diagnostics: string[] } {
  const outCheat = scanOutputForCheats(output);
  const srcCheat = proofSource
    ? scanLeanSourceForCheats(proofSource)
    : { hasSorry: false, hasCustomAxiom: false, diagnostics: [] };
  return {
    hasSorry: outCheat.hasSorry || srcCheat.hasSorry,
    hasCustomAxiom: outCheat.hasCustomAxiom || srcCheat.hasCustomAxiom,
    diagnostics: [...outCheat.diagnostics, ...srcCheat.diagnostics],
  };
}

function buildCheckResult(
  proved: boolean,
  provedSet: ReadonlySet<string>,
  missingNames: string[],
  failedSet: ReadonlySet<string>,
  cheat: { hasSorry: boolean; hasCustomAxiom: boolean },
  diagnostics: string[],
): ProofOutputCheckResult {
  return {
    proved,
    provedNames: Array.from(provedSet).sort(),
    missingNames,
    failedNames: Array.from(failedSet).sort(),
    hasSorry: cheat.hasSorry,
    hasCustomAxiom: cheat.hasCustomAxiom,
    diagnostics,
  };
}

/**
 * Strictly verify Veil (`quint verify --backend veil --proofs`) output.
 * Does NOT trust exit code alone: requires `✓ <name> is proved` for every expected invariant
 * and rejects any `sorry` / `admit` / custom `axiom`.
 */
export function verifyVeilProofOutput(
  output: string,
  expectedInvariants: readonly string[],
  proofSource?: string,
): ProofOutputCheckResult {
  const provedSet = new Set<string>();
  const failedSet = new Set<string>();
  const diagnostics: string[] = [];

  for (const line of output.split(/\r?\n/)) {
    const provedMatch = line.match(/✓\s+([^\s]+)\s+is proved/);
    if (provedMatch?.[1]) {
      provedSet.add(provedMatch[1]);
    }
    const failedMatch = line.match(/[✗✘]\s+([^\s]+)/);
    if (failedMatch?.[1]) {
      failedSet.add(failedMatch[1]);
    }
  }

  const missingNames = expectedInvariants.filter((name) => !provedSet.has(name));
  for (const name of missingNames) {
    diagnostics.push(`Missing Veil proof confirmation: "✓ ${name} is proved"`);
  }

  const cheat = combineCheatScans(output, proofSource);
  diagnostics.push(...cheat.diagnostics);

  const proved =
    expectedInvariants.length > 0 &&
    missingNames.length === 0 &&
    failedSet.size === 0 &&
    !cheat.hasSorry &&
    !cheat.hasCustomAxiom;

  return buildCheckResult(proved, provedSet, missingNames, failedSet, cheat, diagnostics);
}

/**
 * Strictly verify `leanfran check` output.
 * `leanfran check` can exit 0 even when proof obligations fail or contain `sorry`,
 * so we explicitly parse obligation status lines and scan for `sorry` / `axiom`.
 */
export function verifyLeanfranProofOutput(
  output: string,
  expectedObligations: readonly string[],
  proofSource?: string,
): ProofOutputCheckResult {
  const provedSet = new Set<string>();
  const failedSet = new Set<string>();
  const diagnostics: string[] = [];

  for (const line of output.split(/\r?\n/)) {
    const refinesProved = line.match(/^\s*(?:✓\s+)?([^\s:]+)\s*(?:\[[^\]]+\])?:\s*proved\b/i);
    if (refinesProved?.[1]) {
      provedSet.add(refinesProved[1]);
      continue;
    }
    const veilStyleProved = line.match(/✓\s+([^\s]+)\s+is proved/);
    if (veilStyleProved?.[1]) {
      provedSet.add(veilStyleProved[1]);
      continue;
    }
    const failedMatch = line.match(
      /^\s*(?:[✗✘]\s+)?([^\s:]+)\s*(?:\[[^\]]+\])?:\s*(?:failed|error)\b/i,
    );
    if (failedMatch?.[1]) {
      failedSet.add(failedMatch[1]);
    }
  }

  if (/\berror:/i.test(output)) {
    diagnostics.push('leanfran output contains compiler/proof errors.');
  }

  const missingNames = expectedObligations.filter((name) => !provedSet.has(name));
  for (const name of missingNames) {
    diagnostics.push(`Missing leanfran proved obligation: "${name}"`);
  }

  const cheat = combineCheatScans(output, proofSource);
  diagnostics.push(...cheat.diagnostics);

  const hasErrors = /\berror:/i.test(output);
  const hasRequiredProved =
    expectedObligations.length > 0 ? missingNames.length === 0 : provedSet.size > 0;
  if (expectedObligations.length === 0 && provedSet.size === 0) {
    diagnostics.push('No proved obligations found in leanfran output.');
  }

  const proved =
    hasRequiredProved &&
    failedSet.size === 0 &&
    !hasErrors &&
    !cheat.hasSorry &&
    !cheat.hasCustomAxiom;

  return buildCheckResult(proved, provedSet, missingNames, failedSet, cheat, diagnostics);
}

/**
 * Strictly verify Aeneas (`lake build ...`) output and proof source.
 */
export function verifyAeneasProofOutput(
  output: string,
  exitCode: number,
  proofSource?: string,
): ProofOutputCheckResult {
  const diagnostics: string[] = [];

  if (exitCode !== 0) {
    diagnostics.push(`Aeneas Lean build exited with code ${exitCode}.`);
  }
  if (/\berror:/i.test(output)) {
    diagnostics.push('Aeneas Lean build output contains errors.');
  }

  const cheat = combineCheatScans(output, proofSource);
  diagnostics.push(...cheat.diagnostics);

  const proved =
    exitCode === 0 && !/\berror:/i.test(output) && !cheat.hasSorry && !cheat.hasCustomAxiom;

  return {
    proved,
    provedNames: [],
    missingNames: [],
    failedNames: [],
    hasSorry: cheat.hasSorry,
    hasCustomAxiom: cheat.hasCustomAxiom,
    diagnostics,
  };
}
