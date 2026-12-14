// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as path from 'node:path';
import type {
  LeanImplBackend,
  LeanImplTarget,
  LeanPlan,
  LeanSpecTarget,
  LoadedSrsProject,
  PlannedImplInvariant,
  PlannedSpecInvariant,
} from './types.ts';

export const DEFAULT_LEAN_TOOLCHAIN = 'leanprover/lean4:v4.35.0';

function toPascalCase(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function inferModuleNameFromFile(filePath: string): string {
  const base = path.posix.basename(filePath, path.posix.extname(filePath));
  return base.replace(/[^a-zA-Z0-9_]/g, '_');
}

function resolveImplBackend(language: string): LeanImplBackend | undefined {
  const normalized = language.trim().toLowerCase();
  if (normalized === 'typescript' || normalized === 'ts') {
    return 'leanfran';
  }
  if (normalized === 'rust' || normalized === 'rs') {
    return 'aeneas';
  }
  return undefined;
}

export interface GenerateLeanPlanOptions {
  leanToolchain?: string;
}

/**
 * Derive Veil specification proof targets (`lean-spec`) and leanfran/Aeneas
 * aggregate implementation proof targets (`lean-impl`) from `srs.md`.
 */
export function generateLeanPlan(
  project: LoadedSrsProject,
  options: GenerateLeanPlanOptions = {},
): LeanPlan {
  const specTargets: LeanSpecTarget[] = [];

  for (const model of project.formalModels) {
    const defaultFile = model.files[0]?.path;
    const byFile = new Map<string, PlannedSpecInvariant[]>();

    for (const mapping of model.formalizes ?? []) {
      if (mapping.as !== 'invariant' || !mapping.definition) {
        continue;
      }
      const targetFile = mapping.file ?? defaultFile;
      if (!targetFile) {
        continue;
      }
      const list = byFile.get(targetFile) ?? [];
      list.push({
        ref: mapping.ref,
        definition: mapping.definition,
        file: targetFile,
        ...(mapping.partial ? { partial: true } : {}),
        ...(mapping.note ? { note: mapping.note } : {}),
      });
      byFile.set(targetFile, list);
    }

    for (const [qntFile, invariants] of byFile.entries()) {
      const mainModule = inferModuleNameFromFile(qntFile);
      const proofBase = `${toPascalCase(mainModule)}Proof.lean`;
      const proofFile = `lean/${proofBase}`;
      const invNames = Array.from(new Set(invariants.map((i) => i.definition)));

      specTargets.push({
        modelId: model.id,
        qntFile,
        mainModule,
        proofFile,
        invariants,
        command: [
          'quint',
          'verify',
          qntFile,
          '--main',
          mainModule,
          '--backend',
          'veil',
          '--proofs',
          proofFile,
          '--invariants',
          invNames.join(','),
        ],
      });
    }
  }

  const aggregateInvariants = new Map<string, PlannedImplInvariant[]>();
  for (const prop of project.derivedProperties) {
    if (prop.kind !== 'invariant') {
      continue;
    }
    const agg = prop.aggregate ?? 'Domain';
    const list = aggregateInvariants.get(agg) ?? [];
    list.push({
      ref: prop.id,
      description: prop.description,
      aggregate: agg,
    });
    aggregateInvariants.set(agg, list);
  }

  const configuredTargets = project.policy?.targets ?? [];
  const effectiveTargets =
    configuredTargets.length > 0
      ? configuredTargets
      : [{ id: 'default-ts', language: 'typescript' }];

  const implTargets: LeanImplTarget[] = [];
  for (const target of effectiveTargets) {
    const backend = resolveImplBackend(target.language);
    if (!backend) {
      continue;
    }
    for (const [aggregate, invariants] of aggregateInvariants.entries()) {
      const aggPascal = toPascalCase(aggregate);
      if (backend === 'leanfran') {
        const proofFile = `lean/Proofs/${aggPascal}KernelProof.lean`;
        implTargets.push({
          targetId: target.id,
          language: target.language,
          backend,
          aggregate,
          proofFile,
          kernelFile: `src/${aggregate.toLowerCase()}Kernel.ts`,
          invariants,
          command: ['leanfran', 'check'],
        });
      } else {
        const proofFile = `lean/Proofs/${aggPascal}AeneasProof.lean`;
        implTargets.push({
          targetId: target.id,
          language: target.language,
          backend,
          aggregate,
          proofFile,
          invariants,
          command: ['lake', 'build', `Proofs.${aggPascal}AeneasProof`],
        });
      }
    }
  }

  return {
    schema_version: '1.0',
    evidence_dir: project.evidenceDir,
    lean_toolchain: options.leanToolchain ?? DEFAULT_LEAN_TOOLCHAIN,
    spec_targets: specTargets,
    impl_targets: implTargets,
  };
}
