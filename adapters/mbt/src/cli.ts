// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as path from 'node:path';
import {
  deriveTraceConfig,
  generateDriverSkeleton,
  generateItfTraces,
  loadSrsProject,
  writeGeneratedDriver,
  type DriverLanguage,
} from './index.ts';

function printUsage(): void {
  console.log(
    [
      'Usage: node src/cli.ts <command> [args]',
      '',
      'Commands:',
      '  derive-config <srs-dir-or-file>                  Derive trace generation config JSON from srs.md',
      '  generate-traces <srs-dir-or-file> [traces-dir]   Derive config and generate ITF traces via Quint',
      '  scaffold-driver <quint-file> <typescript|go|rust> [out-dir]',
      '                                                   Generate a trace replay driver skeleton',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;
  if (!command || command === '--help' || command === '-h') {
    printUsage();
    return;
  }

  if (command === 'derive-config') {
    const target = args[0];
    if (!target) {
      throw new Error('Missing <srs-dir-or-file> argument');
    }
    const project = await loadSrsProject(target);
    const config = await deriveTraceConfig(project);
    console.log(JSON.stringify(config, null, 2));
    return;
  }

  if (command === 'generate-traces') {
    const target = args[0];
    if (!target) {
      throw new Error('Missing <srs-dir-or-file> argument');
    }
    const tracesDir = args[1];
    const project = await loadSrsProject(target);
    const config = await deriveTraceConfig(project);
    const result = await generateItfTraces({
      projectRoot: project.projectRoot,
      config,
      tracesDir,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === 'scaffold-driver') {
    const quintFile = args[0];
    const lang = args[1] as DriverLanguage | undefined;
    const outDir = args[2];
    if (!quintFile || !lang || !['typescript', 'go', 'rust'].includes(lang)) {
      throw new Error('Usage: scaffold-driver <quint-file> <typescript|go|rust> [out-dir]');
    }
    const driver = await generateDriverSkeleton(path.resolve(quintFile), lang);
    if (outDir) {
      const written = await writeGeneratedDriver(path.resolve(outDir), driver);
      console.log(written);
    } else {
      console.log(driver.content);
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
