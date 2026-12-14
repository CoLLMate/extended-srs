// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export { buildLeanOutcome, writeLeanOutcome } from './evidenceWriter.ts';
export {
  scanLeanSourceForCheats,
  stripLeanComments,
  verifyAeneasProofOutput,
  verifyLeanfranProofOutput,
  verifyVeilProofOutput,
} from './outputParser.ts';
export { DEFAULT_LEAN_TOOLCHAIN, generateLeanPlan } from './planGenerator.ts';
export { defaultCommandExecutor, runLeanAdapter } from './runner.ts';
export { generateScaffoldFiles, writeScaffoldFiles } from './scaffoldGenerator.ts';
export {
  computeArtifactHashes,
  computeFileSha256,
  loadSrsProject,
  toPosixPath,
} from './srsLoader.ts';
export type {
  CommandExecutionInput,
  CommandExecutionOutput,
  CommandExecutor,
  LeanAdapterRunResult,
  LeanImplBackend,
  LeanImplTarget,
  LeanLane,
  LeanNegativeControlSpec,
  LeanPlan,
  LeanRunOptions,
  LeanSpecTarget,
  LoadedSrsProject,
  PlannedImplInvariant,
  PlannedSpecInvariant,
  ProofOutputCheckResult,
  ScaffoldFile,
  ScaffoldResult,
} from './types.ts';
