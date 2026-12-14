// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { ModelCheckProfile, VerificationTarget } from 'extended-srs-core/verification';
import { toPosixPath } from './srsLoader.ts';
import type { DerivedTraceConfig, MbtLoadedSrsProject, TraceGenerationRow } from './types.ts';

export interface DeriveTraceConfigOptions {
  samples?: number;
  maxSteps?: number;
  seed?: string;
  mainModules?: Record<string, string>;
  initActions?: Record<string, string>;
  stepActions?: Record<string, string>;
}

interface QuintFileSummary {
  moduleName?: string;
  actions: string[];
  vars: string[];
}

export async function inspectQuintFile(filePath: string): Promise<QuintFileSummary> {
  let content: string;
  try {
    content = await fs.readFile(filePath, 'utf8');
  } catch {
    return { actions: [], vars: [] };
  }

  let moduleName: string | undefined;
  const actions: string[] = [];
  const vars: string[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/\/\/.*$/, '').trim();
    if (!line) {
      continue;
    }
    const modMatch = /^module\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line);
    if (modMatch) {
      moduleName = modMatch[1];
      continue;
    }
    const varMatch = /^var\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(line);
    if (varMatch) {
      vars.push(varMatch[1]);
      continue;
    }
    const actionMatch = /^action\s+([A-Za-z_][A-Za-z0-9_]*)\b/.exec(line);
    if (actionMatch) {
      actions.push(actionMatch[1]);
    }
  }

  return { moduleName, actions, vars };
}

function readNumericBound(
  profile: ModelCheckProfile | undefined,
  keys: string[],
): number | undefined {
  if (!profile || !profile.bounds) {
    return undefined;
  }
  for (const key of keys) {
    const val = profile.bounds[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return Math.floor(val);
    }
  }
  return undefined;
}

function readStringBound(
  profile: ModelCheckProfile | undefined,
  keys: string[],
): string | undefined {
  if (!profile || !profile.bounds) {
    return undefined;
  }
  for (const key of keys) {
    const val = profile.bounds[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function deriveSeed(baseSeed: string | undefined, index: number): string {
  if (baseSeed && index === 0) {
    return baseSeed;
  }
  const baseHex = baseSeed?.startsWith('0x') ? Number.parseInt(baseSeed.slice(2), 16) : 0x5c0e0001;
  const numeric = Number.isFinite(baseHex) ? baseHex + index : 0x5c0e0001 + index;
  return `0x${numeric.toString(16)}`;
}

/**
 * Derive MBT trace generation settings (samples, maxSteps, seed, main, init, step, targetIds, refs)
 * from `srs.md` (`formal_models[]` and `verification-policy`).
 */
export async function deriveTraceConfig(
  project: MbtLoadedSrsProject,
  options: DeriveTraceConfigOptions = {},
): Promise<DerivedTraceConfig> {
  const profiles: ModelCheckProfile[] = project.policy?.model_check?.profiles ?? [];
  const targets: VerificationTarget[] = project.policy?.targets ?? [];
  const targetIds = targets.map((t) => t.id);

  const primaryProfile = profiles[0];
  const defaultSamples =
    options.samples ??
    readNumericBound(primaryProfile, ['mbt_samples', 'n_traces', 'samples', 'max_samples']) ??
    20;
  const defaultMaxSteps =
    options.maxSteps ??
    readNumericBound(primaryProfile, ['mbt_max_steps', 'max_steps', 'depth', 'steps']) ??
    20;

  const rows: TraceGenerationRow[] = [];
  let rowIndex = 0;

  for (const model of project.formalModels) {
    const modelRefs = Array.from(
      new Set((model.formalizes ?? []).map((m) => m.ref).filter((r) => r.length > 0)),
    );

    for (const fileEntry of model.files) {
      const relSpec = toPosixPath(fileEntry.path);
      const fullSpec = path.join(project.projectRoot, relSpec);
      const summary = await inspectQuintFile(fullSpec);

      const main =
        options.mainModules?.[relSpec] ??
        summary.moduleName ??
        path.basename(relSpec, path.extname(relSpec));
      const init =
        options.initActions?.[relSpec] ??
        (summary.actions.includes('init') ? 'init' : (summary.actions[0] ?? 'init'));
      let defaultStep = summary.actions[1] ?? 'step';
      if (summary.actions.includes('mbtStep')) {
        defaultStep = 'mbtStep';
      } else if (summary.actions.includes('step')) {
        defaultStep = 'step';
      }
      const step = options.stepActions?.[relSpec] ?? defaultStep;

      const rowProfiles = profiles.length > 0 ? profiles : [undefined];
      for (const profile of rowProfiles) {
        const samples =
          options.samples ??
          readNumericBound(profile, ['mbt_samples', 'n_traces', 'samples', 'max_samples']) ??
          defaultSamples;
        const maxSteps =
          options.maxSteps ??
          readNumericBound(profile, ['mbt_max_steps', 'max_steps', 'depth', 'steps']) ??
          defaultMaxSteps;
        const seed =
          readStringBound(profile, ['seed', 'mbt_seed']) ?? deriveSeed(options.seed, rowIndex);

        const suffix = profile ? `-${profile.name}` : '';
        rows.push({
          name: `${model.id}-${main}${suffix}`,
          modelId: model.id,
          spec: relSpec,
          main,
          init,
          step,
          samples,
          maxSteps,
          seed,
          ...(profile ? { profile: profile.name } : {}),
          targetIds,
          refs: modelRefs,
        });
        rowIndex += 1;
      }
    }
  }

  return {
    schema_version: '1.0',
    evidence_dir: project.evidenceDir,
    targets,
    rows,
  };
}
