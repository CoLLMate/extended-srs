// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { VerificationOutcome, VerificationOutcomeEntry } from 'extended-srs-core/verification';
import type {
  EvaluateMutationOptions,
  MutationCounts,
  MutationEvaluationResult,
  MutationReportInput,
  StrykerJsonReport,
} from './types.ts';

function isStrykerReport(report: MutationReportInput): report is StrykerJsonReport {
  return (
    typeof report === 'object' &&
    report !== null &&
    'files' in report &&
    typeof report.files === 'object' &&
    report.files !== null
  );
}

function roundScore(score: number): number {
  return Math.round(score * 100) / 100;
}

export function parseMutationReport(report: MutationReportInput): MutationCounts {
  let killed = 0;
  let survived = 0;
  let timeout = 0;
  let noCoverage = 0;
  let compileError = 0;
  let runtimeError = 0;
  let ignored = 0;

  if (isStrykerReport(report)) {
    for (const fileReport of Object.values(report.files)) {
      if (!fileReport || !Array.isArray(fileReport.mutants)) {
        continue;
      }
      for (const mutant of fileReport.mutants) {
        switch (mutant.status) {
          case 'Killed':
            killed += 1;
            break;
          case 'Survived':
            survived += 1;
            break;
          case 'Timeout':
            timeout += 1;
            break;
          case 'NoCoverage':
            noCoverage += 1;
            break;
          case 'CompileError':
            compileError += 1;
            break;
          case 'RuntimeError':
            runtimeError += 1;
            break;
          case 'Ignored':
          case 'Pending':
            ignored += 1;
            break;
          default:
            survived += 1;
            break;
        }
      }
    }
  } else {
    killed = Math.max(0, report.killed);
    survived = Math.max(0, report.survived);
    timeout = Math.max(0, report.timeout ?? 0);
    noCoverage = Math.max(0, report.noCoverage ?? 0);
    compileError = Math.max(0, report.compileError ?? 0);
    runtimeError = Math.max(0, report.runtimeError ?? 0);
    ignored = Math.max(0, report.ignored ?? 0);
  }

  const totalMutants = killed + survived + timeout + noCoverage;
  const detected = killed + timeout;
  const computedScore = totalMutants === 0 ? 100 : roundScore((detected / totalMutants) * 100);
  const mutationScore =
    !isStrykerReport(report) &&
    typeof report.mutationScore === 'number' &&
    Number.isFinite(report.mutationScore)
      ? roundScore(report.mutationScore)
      : computedScore;

  return {
    killed,
    survived,
    timeout,
    noCoverage,
    compileError,
    runtimeError,
    ignored,
    totalMutants,
    detected,
    mutationScore,
  };
}

export function evaluateMutationReport(options: EvaluateMutationOptions): MutationEvaluationResult {
  const ranAt = options.ranAt ?? new Date().toISOString();
  const isControl = Boolean(options.control);
  const counts = parseMutationReport(options.report);

  const scoreOk = counts.mutationScore >= options.threshold;
  const survivedOk = !options.failOnSurvived || counts.survived === 0;
  const passed = scoreOk && survivedOk;

  const scope: Record<string, unknown> = {
    mutationScore: counts.mutationScore,
    totalMutants: counts.totalMutants,
    killed: counts.killed,
    survived: counts.survived,
    timeout: counts.timeout,
    noCoverage: counts.noCoverage,
    threshold: options.threshold,
  };

  const reasons: string[] = [];
  if (!scoreOk) {
    reasons.push(`mutationScore ${counts.mutationScore}% < threshold ${options.threshold}%`);
  }
  if (!survivedOk) {
    reasons.push(`${counts.survived} surviving mutant(s)`);
  }
  const noteParts: string[] = [];
  if (options.note) {
    noteParts.push(options.note);
  }
  if (reasons.length > 0) {
    noteParts.push(reasons.join('; '));
  }

  const entries: VerificationOutcomeEntry[] = options.refs.map((ref) => ({
    ref,
    result: passed ? 'passed' : 'failed',
    strength: 'check',
    control: isControl,
    scope: { ...scope },
    ...(noteParts.length > 0 ? { note: noteParts.join('; ') } : {}),
  }));

  const outcome: VerificationOutcome = {
    schema_version: '1.0',
    lane: 'mutation',
    ...(options.target ? { target: options.target } : {}),
    tool: {
      name: options.toolName ?? 'stryker',
      ...(options.toolVersion ? { version: options.toolVersion } : {}),
    },
    execution_mode: 'rerun',
    ran_at: ranAt,
    artifact_hashes: { ...options.artifactHashes },
    outcomes: entries,
  };

  return {
    counts,
    passed,
    threshold: options.threshold,
    outcome,
  };
}
