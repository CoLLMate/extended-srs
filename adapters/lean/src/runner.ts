// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { VerificationOutcome, VerificationOutcomeEntry } from 'extended-srs-core/verification';
import { onExit } from 'signal-exit';
import { buildLeanOutcome, writeLeanOutcome } from './evidenceWriter.ts';
import {
  verifyAeneasProofOutput,
  verifyLeanfranProofOutput,
  verifyVeilProofOutput,
} from './outputParser.ts';
import { generateLeanPlan } from './planGenerator.ts';
import { loadSrsProject } from './srsLoader.ts';
import type {
  CommandExecutionInput,
  CommandExecutionOutput,
  CommandExecutor,
  LeanAdapterRunResult,
  LeanImplTarget,
  LeanNegativeControlSpec,
  LeanRunOptions,
  LeanSpecTarget,
  ProofOutputCheckResult,
} from './types.ts';

const DEFAULT_TIMEOUT_MS = 180_000;

function terminateVerifier(child: ChildProcess): void {
  const { pid } = child;
  if (pid === undefined) {
    return;
  }

  if (process.platform === 'win32') {
    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }
    const taskkill = path.win32.join(
      process.env.SystemRoot ?? 'C:\\Windows',
      'System32',
      'taskkill.exe',
    );
    const killer = spawn(taskkill, ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.once('error', () => child.kill('SIGKILL'));
    killer.once('exit', (code) => {
      if (code !== 0) {
        child.kill('SIGKILL');
      }
    });
    killer.unref();
    return;
  }

  // The group can still own the output pipes after its leader has exited.
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') {
      child.kill('SIGKILL');
    }
  }
}

export const defaultCommandExecutor: CommandExecutor = async (
  input: CommandExecutionInput,
): Promise<CommandExecutionOutput> => {
  const child = spawn(input.command, input.args, {
    cwd: input.cwd,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const removeExitHandler = onExit(() => terminateVerifier(child));
  let stdout = '';
  let stderr = '';
  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<CommandExecutionOutput>((resolve, reject) => {
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.once('error', reject);
      child.once('close', (code) => resolve({ exitCode: code ?? 1, stdout, stderr }));
      timer = setTimeout(() => {
        resolve({ exitCode: 124, stdout, stderr: stderr + '\nCommand timed out' });
        terminateVerifier(child);
        // A process outside the verifier's group may still have inherited these pipes.
        child.stdout.destroy();
        child.stderr.destroy();
        child.unref();
      }, input.timeoutMs);
    });
  } finally {
    clearTimeout(timer);
    removeExitHandler();
  }
};

async function readOptionalFile(fullPath: string): Promise<string | undefined> {
  try {
    return await fs.readFile(fullPath, 'utf8');
  } catch {
    return undefined;
  }
}

type ExecuteProof = (argv: readonly string[]) => Promise<CommandExecutionOutput>;

async function runNegativeControl(
  projectRoot: string,
  spec: LeanNegativeControlSpec,
  execute: ExecuteProof,
): Promise<{ check: ProofOutputCheckResult; entry: VerificationOutcomeEntry }> {
  const proofSource = await readOptionalFile(path.join(projectRoot, spec.targetFile));
  let check: ProofOutputCheckResult;

  if (spec.command && spec.command.length > 0) {
    const execRes = await execute(spec.command);
    const combined = `${execRes.stdout}\n${execRes.stderr}`;
    if (spec.lane === 'lean-spec') {
      check = verifyVeilProofOutput(combined, spec.expectedNames ?? [], proofSource);
    } else if (spec.command[0] === 'leanfran') {
      check = verifyLeanfranProofOutput(combined, spec.expectedNames ?? [], proofSource);
    } else {
      check = verifyAeneasProofOutput(combined, execRes.exitCode, proofSource);
    }
  } else {
    // Source-only negative control (e.g. sorry-injected proof file)
    check = verifyAeneasProofOutput('', 0, proofSource ?? 'sorry');
  }

  // For a negative control, failing the proof check means the defect was caught (`result: 'failed'`).
  const entry: VerificationOutcomeEntry = {
    ref: spec.ref,
    result: check.proved ? 'proved' : 'failed',
    strength: 'proof',
    control: true,
    note:
      spec.description ??
      (check.proved
        ? `Negative control (${spec.kind}) unexpectedly proved`
        : `Negative control (${spec.kind}) caught defect: ${check.diagnostics.join('; ')}`),
  };

  return { check, entry };
}

async function collectLaneNegativeControls(
  projectRoot: string,
  laneControls: readonly LeanNegativeControlSpec[],
  execute: ExecuteProof,
  artifactPaths: string[],
  entries: VerificationOutcomeEntry[],
  controlChecks: Array<{ spec: LeanNegativeControlSpec; check: ProofOutputCheckResult }>,
): Promise<void> {
  for (const ctrl of laneControls) {
    artifactPaths.push(ctrl.targetFile);
    const res = await runNegativeControl(projectRoot, ctrl, execute);
    controlChecks.push({ spec: ctrl, check: res.check });
    entries.push(res.entry);
  }
}

interface LaneRunContext {
  project: Awaited<ReturnType<typeof loadSrsProject>>;
  execute: ExecuteProof;
  toolVersion?: string;
  ranAt?: string;
  negativeControls: readonly LeanNegativeControlSpec[];
  controlChecks: Array<{ spec: LeanNegativeControlSpec; check: ProofOutputCheckResult }>;
  outcomes: VerificationOutcome[];
  evidencePaths: string[];
}

async function finalizeLaneOutcome(
  ctx: LaneRunContext,
  lane: 'lean-spec' | 'lean-impl',
  toolName: string,
  fileName: string,
  artifactPaths: string[],
  entries: VerificationOutcomeEntry[],
  target?: string,
): Promise<void> {
  await collectLaneNegativeControls(
    ctx.project.projectRoot,
    ctx.negativeControls.filter((c) => c.lane === lane),
    ctx.execute,
    artifactPaths,
    entries,
    ctx.controlChecks,
  );
  const outcome = await buildLeanOutcome({
    project: ctx.project,
    lane,
    toolName,
    toolVersion: ctx.toolVersion,
    target,
    outcomes: entries,
    artifactPaths,
    ranAt: ctx.ranAt,
  });
  const evidencePath = await writeLeanOutcome(
    ctx.project.projectRoot,
    ctx.project.evidenceDir,
    outcome,
    fileName,
  );
  ctx.outcomes.push(outcome);
  ctx.evidencePaths.push(evidencePath);
}

/**
 * Run Lean specification proofs (`lean-spec` / Veil) and implementation proofs
 * (`lean-impl` / leanfran & Aeneas), evaluate negative controls, and write
 * schema-valid `VerificationOutcome` JSON evidence files.
 */
export async function runLeanAdapter(
  projectOrFilePath: string,
  options: LeanRunOptions = {},
): Promise<LeanAdapterRunResult> {
  const project = await loadSrsProject(projectOrFilePath);
  const plan = generateLeanPlan(project, { leanToolchain: options.leanToolchain });
  const executor = options.commandExecutor ?? defaultCommandExecutor;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const execute: ExecuteProof = async ([command, ...args]) => {
    if (!command) {
      throw new Error('Missing proof command');
    }
    const result = await executor({ command, args, cwd: project.projectRoot, timeoutMs });
    if (result.exitCode === 124) {
      throw new Error(`Proof command timed out: ${command}`);
    }
    return result;
  };
  const laneFilter = options.lane ?? 'all';
  const negativeControls = options.negativeControls ?? [];

  const outcomes: VerificationOutcome[] = [];
  const evidencePaths: string[] = [];
  const specChecks: Array<{ target: LeanSpecTarget; check: ProofOutputCheckResult }> = [];
  const implChecks: Array<{ target: LeanImplTarget; check: ProofOutputCheckResult }> = [];
  const controlChecks: Array<{ spec: LeanNegativeControlSpec; check: ProofOutputCheckResult }> = [];
  const ctx: LaneRunContext = {
    project,
    execute,
    toolVersion: options.toolVersion,
    ranAt: options.ranAt,
    negativeControls,
    controlChecks,
    outcomes,
    evidencePaths,
  };

  if ((laneFilter === 'all' || laneFilter === 'lean-spec') && plan.spec_targets.length > 0) {
    const entries: VerificationOutcomeEntry[] = [];
    const artifactPaths: string[] = [...(options.extraArtifactPaths ?? [])];

    for (const target of plan.spec_targets) {
      artifactPaths.push(target.qntFile, target.proofFile);
      const execRes = await execute(target.command);
      const combined = `${execRes.stdout}\n${execRes.stderr}`;
      const proofSource = await readOptionalFile(path.join(project.projectRoot, target.proofFile));
      const invNames = Array.from(new Set(target.invariants.map((i) => i.definition)));
      const check = verifyVeilProofOutput(combined, invNames, proofSource);
      specChecks.push({ target, check });

      for (const inv of target.invariants) {
        const invProved =
          check.proved ||
          (check.provedNames.includes(inv.definition) &&
            !check.hasSorry &&
            !check.hasCustomAxiom &&
            !check.failedNames.includes(inv.definition));
        entries.push({
          ref: inv.ref,
          result: invProved ? 'proved' : 'failed',
          strength: 'proof',
          ...(invProved ? {} : { note: check.diagnostics.join('; ') || 'Veil proof failed' }),
        });
      }
    }

    await finalizeLaneOutcome(
      ctx,
      'lean-spec',
      'veil',
      'lean-spec-veil.json',
      artifactPaths,
      entries,
    );
  }

  if ((laneFilter === 'all' || laneFilter === 'lean-impl') && plan.impl_targets.length > 0) {
    const byBackend = new Map<string, LeanImplTarget[]>();
    for (const target of plan.impl_targets) {
      const list = byBackend.get(target.backend) ?? [];
      list.push(target);
      byBackend.set(target.backend, list);
    }

    for (const [backend, targets] of byBackend.entries()) {
      const entries: VerificationOutcomeEntry[] = [];
      const artifactPaths: string[] = [...(options.extraArtifactPaths ?? [])];

      for (const target of targets) {
        artifactPaths.push(target.proofFile);
        if (target.kernelFile) {
          artifactPaths.push(target.kernelFile);
        }
        const execRes = await execute(target.command);
        const combined = `${execRes.stdout}\n${execRes.stderr}`;
        const proofSource = await readOptionalFile(
          path.join(project.projectRoot, target.proofFile),
        );

        const check =
          backend === 'leanfran'
            ? verifyLeanfranProofOutput(
                combined,
                target.invariants.map((i) => i.ref),
                proofSource,
              )
            : verifyAeneasProofOutput(combined, execRes.exitCode, proofSource);
        implChecks.push({ target, check });

        for (const inv of target.invariants) {
          entries.push({
            ref: inv.ref,
            result: check.proved ? 'proved' : 'failed',
            strength: 'proof',
            ...(check.proved
              ? {}
              : { note: check.diagnostics.join('; ') || `${backend} proof failed` }),
          });
        }
      }

      await finalizeLaneOutcome(
        ctx,
        'lean-impl',
        backend,
        `lean-impl-${backend}.json`,
        artifactPaths,
        entries,
        targets[0]?.targetId,
      );
    }
  }

  return {
    plan,
    outcomes,
    evidencePaths,
    specChecks,
    implChecks,
    controlChecks,
  };
}
