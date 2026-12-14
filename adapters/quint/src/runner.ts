// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify, stripVTControlCharacters } from 'node:util';
import type { ModelCheckProfile, VerificationOutcomeEntry } from 'extended-srs-core/verification';
import {
  buildCounterexampleDiagnostic,
  buildExecutionErrorDiagnostic,
  classifyQuintRunResult,
  type ExecResult,
  summarizeExecutionError,
} from './diagnostics.ts';
import { lookupSrsRefs } from './planGenerator.ts';
import type {
  CounterexampleDiagnostic,
  ExecutionErrorDiagnostic,
  NegativeControlSpec,
  PlannedModel,
  QuintPlan,
  QuintRunOptions,
} from './types.ts';

export {
  buildCounterexampleDiagnostic,
  buildExecutionErrorDiagnostic,
  classifyQuintRunResult,
  isQuintInvariantViolation,
  summarizeExecutionError,
  type ExecResult,
  type QuintRunClassification,
} from './diagnostics.ts';

const execFileAsync = promisify(execFile);

const ADAPTER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Resolve the `quint` executable (preferring the adapter's local node_modules/.bin/quint). */
export function resolveQuintBinary(): string {
  const localBin = path.join(ADAPTER_ROOT, 'node_modules', '.bin', 'quint');
  if (existsSync(localBin)) {
    return localBin;
  }
  return 'quint';
}

async function runQuintCommand(
  args: string[],
  cwd: string,
  timeoutMs: number,
): Promise<ExecResult> {
  const bin = resolveQuintBinary();
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true, stdout, stderr, exitCode: 0 };
  } catch (err: unknown) {
    const e = err as {
      stdout?: string;
      stderr?: string;
      code?: number | string;
      killed?: boolean;
      signal?: string;
      message?: string;
    };
    return {
      ok: false,
      stdout: typeof e.stdout === 'string' ? e.stdout : '',
      stderr: typeof e.stderr === 'string' ? e.stderr : (e.message ?? ''),
      exitCode: typeof e.code === 'number' && !e.killed && !e.signal ? e.code : null,
    };
  }
}

/** Query the installed Quint version string. */
export async function getQuintVersion(cwd: string): Promise<string | undefined> {
  const res = await runQuintCommand(['--version'], cwd, 10000);
  if (!res.ok) {
    return undefined;
  }
  const trimmed = res.stdout.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveModelProfile(plan: QuintPlan, model: PlannedModel): ModelCheckProfile | undefined {
  if (model.profile) {
    const matched = plan.profiles.find((p) => p.name === model.profile);
    if (matched) {
      return matched;
    }
  }
  return plan.profiles[0];
}

function toPositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

interface QuintRunArgsInput {
  fullFile: string;
  invariant: string;
  maxSamples: number;
  maxSteps: number;
  seed: string;
  main?: string;
  init?: string;
  step?: string;
}

function buildQuintRunArgs(input: QuintRunArgsInput): string[] {
  const args = [
    'run',
    input.fullFile,
    `--invariant=${input.invariant}`,
    `--max-samples=${input.maxSamples}`,
    `--max-steps=${input.maxSteps}`,
    `--seed=${input.seed}`,
  ];
  if (input.main) {
    args.push(`--main=${input.main}`);
  }
  if (input.init) {
    args.push(`--init=${input.init}`);
  }
  if (input.step) {
    args.push(`--step=${input.step}`);
  }
  return args;
}

export interface ExecutionSummary {
  toolVersion?: string;
  typecheckPassed: boolean;
  testsPassed: boolean;
  outcomes: VerificationOutcomeEntry[];
  counterexamples: CounterexampleDiagnostic[];
  executionErrors: ExecutionErrorDiagnostic[];
}

/**
 * Execute Quint typecheck, optional `quint test`, `quint run` for every planned invariant,
 * and negative control checks.
 */
export async function executeQuintPlan(
  projectRoot: string,
  plan: QuintPlan,
  definitionsByFile: Record<string, Array<{ name: string; kind: string }>>,
  options: QuintRunOptions = {},
): Promise<ExecutionSummary> {
  const timeoutMs = options.timeoutMs ?? 120000;
  const seed = options.seed ?? '0x1';
  const runTests = options.runTests ?? true;

  const toolVersion = await getQuintVersion(projectRoot);
  const outcomes: VerificationOutcomeEntry[] = [];
  const counterexamples: CounterexampleDiagnostic[] = [];
  const executionErrors: ExecutionErrorDiagnostic[] = [];
  let typecheckPassed = true;
  let testsPassed = true;

  const checkedFiles = new Set<string>();
  const testedFiles = new Set<string>();

  for (const model of plan.models) {
    const profile = resolveModelProfile(plan, model);
    const maxSamples = options.maxSamples ?? toPositiveInt(profile?.bounds?.max_samples) ?? 200;
    const maxSteps = options.maxSteps ?? toPositiveInt(profile?.bounds?.max_steps) ?? 20;

    for (const relFile of model.files) {
      if (!checkedFiles.has(relFile)) {
        checkedFiles.add(relFile);
        const fullFile = path.join(projectRoot, relFile);
        const tc = await runQuintCommand(
          ['typecheck', fullFile],
          path.dirname(fullFile),
          timeoutMs,
        );
        if (!tc.ok) {
          typecheckPassed = false;
        }
      }

      if (runTests && !testedFiles.has(relFile)) {
        const defs = definitionsByFile[relFile] ?? [];
        const hasRunTests = defs.some((d) => d.kind === 'run' && d.name.endsWith('Test'));
        if (hasRunTests) {
          testedFiles.add(relFile);
          const fullFile = path.join(projectRoot, relFile);
          const testArgs = ['test', fullFile];
          const mainMod = options.mainModules?.[relFile] ?? model.main;
          if (mainMod) {
            testArgs.push(`--main=${mainMod}`);
          }
          const tr = await runQuintCommand(testArgs, path.dirname(fullFile), timeoutMs);
          if (!tr.ok) {
            testsPassed = false;
          }
        }
      }
    }

    for (const inv of model.invariants) {
      const fullFile = path.join(projectRoot, inv.file);
      const mainMod = options.mainModules?.[inv.file] ?? model.main;
      const args = buildQuintRunArgs({
        fullFile,
        invariant: inv.definition,
        maxSamples,
        maxSteps,
        seed,
        main: mainMod,
        init: options.initActions?.[inv.file],
        step: options.stepActions?.[inv.file],
      });

      const res = await runQuintCommand(args, path.dirname(fullFile), timeoutMs);
      const combined = `${res.stdout}\n${res.stderr}`.trim();
      const classification = classifyQuintRunResult(res);
      const scope: Record<string, unknown> = {
        model_id: model.id,
        file: inv.file,
        definition: inv.definition,
        ...(profile ? { profile: profile.name } : {}),
        ...(mainMod ? { main: mainMod } : {}),
        max_samples: maxSamples,
        max_steps: maxSteps,
        seed,
      };

      const entry = { ref: inv.ref, strength: 'sampling' as const, control: false, scope };
      if (classification === 'passed') {
        outcomes.push({ ...entry, result: 'passed' });
      } else if (classification === 'violation') {
        const ce = buildCounterexampleDiagnostic(
          plan,
          model.id,
          inv.file,
          inv.definition,
          combined,
        );
        counterexamples.push(ce);
        outcomes.push({ ...entry, result: 'failed', note: ce.message });
      } else {
        const error = buildExecutionErrorDiagnostic(
          plan,
          model.id,
          inv.file,
          inv.definition,
          combined,
        );
        executionErrors.push(error);
        outcomes.push({ ...entry, result: 'error', note: error.message });
      }
    }

    // Temporal properties are recorded as not_run in fast quint-run mode unless checked by TLC/Apalache.
    for (const temp of model.temporals) {
      outcomes.push({
        ref: temp.ref,
        result: 'not_run',
        strength: 'sampling',
        control: false,
        scope: {
          model_id: model.id,
          file: temp.file,
          definition: temp.definition,
        },
        note: 'Temporal property requires TLC/Apalache model checker; skipped in fast quint-run mode',
      });
    }
  }

  for (const ctrl of options.negativeControls ?? []) {
    const entry = await runNegativeControl(projectRoot, plan, ctrl, timeoutMs);
    outcomes.push(entry);
  }

  return {
    toolVersion,
    typecheckPassed,
    testsPassed,
    outcomes,
    counterexamples,
    executionErrors,
  };
}

/**
 * Execute a negative control (a deliberately broken model) and verify that it fails
 * on the target invariant. Records `control: true` and `result: 'failed'` when caught.
 */
export async function runNegativeControl(
  projectRoot: string,
  plan: QuintPlan,
  spec: NegativeControlSpec,
  timeoutMs = 60000,
): Promise<VerificationOutcomeEntry> {
  const fullFile = path.join(projectRoot, spec.file);
  const maxSamples = spec.maxSamples ?? 200;
  const maxSteps = spec.maxSteps ?? 20;
  const seed = spec.seed ?? '0x1';

  const args = buildQuintRunArgs({
    fullFile,
    invariant: spec.invariant,
    maxSamples,
    maxSteps,
    seed,
    main: spec.main,
    init: spec.init,
    step: spec.step,
  });

  const res = await runQuintCommand(args, path.dirname(fullFile), timeoutMs);
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  const classification = classifyQuintRunResult(res);
  const mappedRefs = lookupSrsRefs(plan, spec.invariant);
  const refNote = mappedRefs.length > 0 ? ` (mapped SRS: ${mappedRefs.join(', ')})` : '';
  const scope = {
    file: spec.file,
    invariant: spec.invariant,
    ...(spec.main ? { main: spec.main } : {}),
    ...(spec.step ? { step: spec.step } : {}),
    max_samples: maxSamples,
    max_steps: maxSteps,
    seed,
  };

  // Quint can print a counterexample before it exits. A partial report cannot certify a control.
  const lines = stripVTControlCharacters(res.stdout).split(/\r?\n/);
  if (
    classification === 'violation' &&
    res.exitCode === 1 &&
    lines.some((line) => line.startsWith('[violation]')) &&
    lines.some((line) => line.trim() === `❌ ${spec.invariant}`) &&
    stripVTControlCharacters(res.stderr).trim() === 'error: Invariant violated'
  ) {
    return {
      ref: spec.ref,
      result: 'failed',
      strength: 'sampling',
      control: true,
      scope,
      note: `Negative control caught defect in "${spec.invariant}"${refNote}${
        spec.description ? `: ${spec.description}` : ''
      }`,
    };
  }

  if (classification !== 'passed') {
    return {
      ref: spec.ref,
      result: 'error',
      strength: 'sampling',
      control: true,
      scope,
      note: `Negative control execution error in "${spec.invariant}"${refNote}: ${summarizeExecutionError(combined)}`,
    };
  }

  return {
    ref: spec.ref,
    result: 'passed',
    strength: 'sampling',
    control: true,
    scope,
    note: `Negative control FAILED to catch defect in "${spec.invariant}"${refNote}`,
  };
}
