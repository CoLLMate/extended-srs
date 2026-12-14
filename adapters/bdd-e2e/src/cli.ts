// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateFeatureFiles, writeFeatureFiles } from './gherkinGenerator.ts';
import { loadAcceptanceScenariosFromFile } from './srsLoader.ts';

function parseArg(args: readonly string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) {
    return undefined;
  }
  return args[idx + 1];
}

export function runCli(args: readonly string[]): number {
  const command = args[0];
  if (command !== 'generate-features') {
    console.error('Usage: node src/cli.ts generate-features --srs <srs.md> --out <dir>');
    return 1;
  }
  const srsArg = parseArg(args, '--srs');
  const outArg = parseArg(args, '--out');
  if (!srsArg || !outArg) {
    console.error('Missing required flags: --srs <srs.md> --out <dir>');
    return 1;
  }

  const { scenarios } = loadAcceptanceScenariosFromFile(resolve(srsArg));
  const features = generateFeatureFiles(scenarios);
  const written = writeFeatureFiles(resolve(outArg), features);
  console.log(JSON.stringify({ scenarios: scenarios.length, written }, null, 2));
  return 0;
}

const entry = process.argv[1];
if (entry && existsSync(entry) && fileURLToPath(import.meta.url) === realpathSync(entry)) {
  process.exitCode = runCli(process.argv.slice(2));
}
