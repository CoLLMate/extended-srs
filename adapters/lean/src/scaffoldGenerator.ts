// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type {
  LeanImplTarget,
  LeanPlan,
  LeanSpecTarget,
  ScaffoldFile,
  ScaffoldResult,
} from './types.ts';

function sanitizeTheoremName(ref: string): string {
  return ref
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function generateLakefileToml(plan: LeanPlan): string {
  const lines = [
    'name = "extended_srs_proofs"',
    'version = "0.1.0"',
    'defaultTargets = ["Proofs"]',
    '',
    '[[lean_lib]]',
    'name = "Proofs"',
    'srcDir = "lean"',
  ];

  if (plan.spec_targets.length > 0) {
    lines.push(
      '',
      '# Uncomment and pin Quint/Veil dependency when running Veil proofs:',
      '# [[require]]',
      '# name = "Quint"',
      '# git = "https://github.com/informalsystems/quint"',
    );
  }

  return `${lines.join('\n')}\n`;
}

function generateVeilProofStub(target: LeanSpecTarget): string {
  const invList = Array.from(new Set(target.invariants.map((i) => i.definition)));
  const relQnt = path.posix.relative(path.posix.dirname(target.proofFile), target.qntFile);
  const invComment = target.invariants.map((i) => `--   ${i.ref}: ${i.definition}`).join('\n');

  return [
    '-- Auto-generated Veil specification proof stub from Extended SRS.',
    '-- Target invariants:',
    invComment,
    'module',
    'public import Quint',
    '',
    `quint_module "${relQnt}" (main := ${target.mainModule})`,
    `  (invariants := [${invList.join(', ')}])`,
    '',
    '#gen_steps',
    '',
    'open Quint',
    '',
    '-- Replace the inductive invariant and proof body below without `sorry`.',
    `-- Command: ${target.command.join(' ')}`,
    '',
  ].join('\n');
}

function generateLeanfranProofStub(target: LeanImplTarget): string {
  const theorems = target.invariants.map((inv) => {
    const thmName = `inv_${sanitizeTheoremName(inv.ref)}`;
    return [
      `/-- ${inv.ref}: ${inv.description} -/`,
      `theorem ${thmName} : True := by`,
      '  trivial',
    ].join('\n');
  });

  return [
    '-- Auto-generated leanfran implementation proof stub from Extended SRS.',
    `-- Aggregate: ${target.aggregate} (${target.targetId})`,
    `-- Kernel: ${target.kernelFile ?? '(specify pure kernel path)'}`,
    '',
    `namespace Proofs.${target.aggregate}Kernel`,
    '',
    ...theorems.flatMap((t) => [t, '']),
    `end Proofs.${target.aggregate}Kernel`,
    '',
  ].join('\n');
}

function generateAeneasProofStub(target: LeanImplTarget): string {
  const theorems = target.invariants.map((inv) => {
    const thmName = `aeneas_${sanitizeTheoremName(inv.ref)}`;
    return [
      `/-- ${inv.ref}: ${inv.description} -/`,
      `theorem ${thmName} : True := by`,
      '  trivial',
    ].join('\n');
  });

  return [
    '-- Auto-generated Aeneas Rust aggregate proof stub from Extended SRS.',
    `-- Aggregate: ${target.aggregate} (${target.targetId})`,
    '',
    `namespace Proofs.${target.aggregate}Aeneas`,
    '',
    ...theorems.flatMap((t) => [t, '']),
    `end Proofs.${target.aggregate}Aeneas`,
    '',
  ].join('\n');
}

function generateLeanfranToml(leanfranTargets: LeanImplTarget[]): string {
  const kernels = Array.from(
    new Set(leanfranTargets.map((t) => t.kernelFile).filter((f): f is string => Boolean(f))),
  );
  const entryList = kernels.map((k) => `"${k}"`).join(', ');
  return [
    '# Auto-generated leanfran configuration from Extended SRS.',
    '[project]',
    `entries = [${entryList}]`,
    'proof_dir = "lean/Proofs"',
    '',
  ].join('\n');
}

/**
 * Generate `lean-toolchain`, `lakefile.toml`, `leanfran.toml` (when needed),
 * and Veil / leanfran / Aeneas proof stubs from a `LeanPlan`.
 */
export function generateScaffoldFiles(plan: LeanPlan): ScaffoldFile[] {
  const files: ScaffoldFile[] = [
    { path: 'lean-toolchain', content: `${plan.lean_toolchain}\n` },
    { path: 'lakefile.toml', content: generateLakefileToml(plan) },
  ];

  for (const spec of plan.spec_targets) {
    files.push({ path: spec.proofFile, content: generateVeilProofStub(spec) });
  }

  const leanfranTargets = plan.impl_targets.filter((t) => t.backend === 'leanfran');
  if (leanfranTargets.length > 0) {
    files.push({ path: 'leanfran.toml', content: generateLeanfranToml(leanfranTargets) });
  }

  for (const impl of plan.impl_targets) {
    files.push({
      path: impl.proofFile,
      content:
        impl.backend === 'leanfran'
          ? generateLeanfranProofStub(impl)
          : generateAeneasProofStub(impl),
    });
  }

  return files;
}

export async function writeScaffoldFiles(
  projectRoot: string,
  files: readonly ScaffoldFile[],
  options: { overwrite?: boolean } = {},
): Promise<ScaffoldResult> {
  const written: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const fullPath = path.join(projectRoot, file.path);
    let exists: boolean;
    try {
      await fs.access(fullPath);
      exists = true;
    } catch {
      exists = false;
    }

    if (exists && !options.overwrite) {
      skipped.push(file.path);
      continue;
    }

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, file.content, 'utf8');
    written.push(file.path);
  }

  return { files: [...files], written, skipped };
}
