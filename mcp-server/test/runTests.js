// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { spawnSync } from 'node:child_process';
import { isolateTestGit } from './fixture.js';

// All test workers and their subprocesses inherit this environment, including
// forks whose working directory is a disposable SRS repository.
const env = { ...process.env };
isolateTestGit(env);
const result = spawnSync(
  process.execPath,
  ['--test', '--test-reporter=spec', ...process.argv.slice(2)],
  {
    env,
    stdio: 'inherit',
  },
);
if (result.error) {
  throw result.error;
}
if (result.signal) {
  process.kill(process.pid, result.signal);
} else {
  process.exitCode = result.status;
}
