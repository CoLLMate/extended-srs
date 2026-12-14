// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadItfTraceFile } from './itfParser.ts';
import type {
  DerivedTraceConfig,
  GeneratedTraceRowSummary,
  TraceGenerationResult,
} from './types.ts';

const execFileAsync = promisify(execFile);

const ADAPTER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveQuintBinary(): string {
  const binName = process.platform === 'win32' ? 'quint.cmd' : 'quint';
  return path.join(ADAPTER_ROOT, 'node_modules', '.bin', binName);
}

export async function getQuintVersion(timeoutMs = 15000): Promise<string> {
  const { stdout } = await execFileAsync(resolveQuintBinary(), ['--version'], {
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
  });
  return stdout.trim();
}

export interface GenerateTracesOptions {
  projectRoot: string;
  config: DerivedTraceConfig;
  tracesDir?: string;
  timeoutMs?: number;
}

/**
 * Generate ITF trace sets from Quint models using a derived `DerivedTraceConfig`.
 */
export async function generateItfTraces(
  options: GenerateTracesOptions,
): Promise<TraceGenerationResult> {
  const { projectRoot, config, timeoutMs = 60000 } = options;
  const tracesDir = path.resolve(projectRoot, options.tracesDir ?? 'mbt-traces');
  const quintBin = resolveQuintBinary();
  const quintVersion = await getQuintVersion(timeoutMs);

  await fs.mkdir(tracesDir, { recursive: true });
  const rows: GeneratedTraceRowSummary[] = [];

  for (const row of config.rows) {
    const rowDir = path.join(tracesDir, row.name);
    await fs.rm(rowDir, { recursive: true, force: true });
    await fs.mkdir(rowDir, { recursive: true });

    const args = [
      'run',
      path.resolve(projectRoot, row.spec),
      '--main',
      row.main,
      '--init',
      row.init,
      '--step',
      row.step,
      '--seed',
      row.seed,
      '--max-samples',
      String(row.samples),
      '--n-traces',
      String(row.samples),
      '--max-steps',
      String(row.maxSteps),
      '--out-itf',
      'trace.itf.json',
    ];

    await execFileAsync(quintBin, args, {
      // Quint expands the first dot in the output template, including dots in directories.
      cwd: rowDir,
      timeout: timeoutMs,
      maxBuffer: 16 * 1024 * 1024,
    });

    const entries = await fs.readdir(rowDir);
    const traceFiles = entries
      .filter((name) => name.endsWith('.itf.json'))
      .sort()
      .map((name) => path.join(rowDir, name));

    const hash = createHash('sha256');
    let totalStates = 0;
    for (const filePath of traceFiles) {
      const content = await fs.readFile(filePath, 'utf8');
      hash.update(path.basename(filePath));
      hash.update('\0');
      hash.update(content);
      const parsed = await loadItfTraceFile(filePath);
      totalStates += parsed.states.length;
    }

    rows.push({
      name: row.name,
      dir: rowDir,
      traceFiles,
      traceCount: traceFiles.length,
      totalStates,
      digest: `sha256:${hash.digest('hex')}`,
    });
  }

  return {
    config,
    tracesDir,
    rows,
    quintVersion,
  };
}
