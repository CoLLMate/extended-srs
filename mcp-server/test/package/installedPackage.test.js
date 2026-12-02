// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
/**
 * End-to-end check of the distributed package: build the archive the way
 * `npm publish` does (`npm pack`, which runs `prepack`), install it into an
 * empty project outside this repository, start the installed
 * `extended-srs-mcp-server` command over stdio and use tools that exercise the
 * bundled core, the schemas and every worker process.
 *
 * Run with `npm run test:package` after `npm ci` in extended-srs-core (with
 * its build) and in this package. Installing the archive needs the npm
 * registry or a warm npm cache for the runtime dependencies.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createSRSFixture, isolateTestGit, sampleSRSFiles } from '../fixture.js';

const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
const repositoryRoot = path.resolve(packageRoot, '..');
const siblingCore = path.join(repositoryRoot, 'extended-srs-core');
const packageName = '@collmate/extended-srs-mcp-server';
const binName = 'extended-srs-mcp-server';
const snapshot = JSON.parse(readFileSync(new URL('../mcp-tools.json', import.meta.url), 'utf8'));

/**
 * Settings `npm run` exports that describe this package rather than the user:
 * its location and npm's own identity. The keys of this package's `.npmrc`
 * are added below. The user's other settings (registry, offline, cache,
 * proxies) stay, so the consumer install uses them like a user's would.
 */
const packageNpmConfig = new Set([
  'global',
  'location',
  'global_prefix',
  'init_module',
  'local_prefix',
  'node_gyp',
  'npm_version',
  'prefix',
  'user_agent',
  ...readFileSync(path.join(packageRoot, '.npmrc'), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith(';'))
    .map((line) => line.split('=')[0].trim().replace(/-/g, '_')),
]);

function isInside(child, parent) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Environment for npm and the installed server. It has no coverage hooks, no
 * module search paths or preloads that could supply what the package lacks,
 * no `node_modules/.bin` directories of this repository on PATH, no Git
 * variables that select another repository, and none of the variables
 * `npm run` sets for this package (its metadata, lifecycle and settings).
 */
function cleanEnv() {
  const env = { ...process.env };
  isolateTestGit(env);
  for (const key of ['NODE_V8_COVERAGE', 'NODE_PATH', 'NODE_OPTIONS']) {
    delete env[key];
  }
  for (const key of Object.keys(env)) {
    const lower = key.toLowerCase();
    const setting = lower.match(/^npm_config_(.+)$/);
    if (
      (setting && packageNpmConfig.has(setting[1])) ||
      (!setting && /^npm_(package|lifecycle)_|^npm_(command|execpath|node_execpath)$/.test(lower))
    ) {
      delete env[key];
    }
  }
  env.PATH = (env.PATH ?? '')
    .split(path.delimiter)
    .filter((entry) => entry && !isInside(path.resolve(entry), repositoryRoot))
    .join(path.delimiter);
  return env;
}

function npm(args, cwd) {
  return execFileSync('npm', args, {
    cwd,
    encoding: 'utf8',
    env: cleanEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** Lists files below `directory`, skipping installed dependencies. */
async function listFiles(directory, base = directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') {
        files.push(...(await listFiles(full, base)));
      }
    } else {
      files.push(path.relative(base, full));
    }
  }
  return files.sort();
}

/**
 * The bundled core must be exactly the package extended-srs-core publishes
 * now, not a copy left by an older `npm ci`: the same files as `npm pack`
 * lists for it (package.json, LICENSE, README, dist, schema and any other
 * declared file), with the same contents.
 */
async function assertBundledCoreIsCurrent(bundledCore) {
  const stale = 'build extended-srs-core and rerun npm ci in mcp-server';
  const [listing] = JSON.parse(
    npm(['pack', '--dry-run', '--json', '--ignore-scripts'], siblingCore),
  );
  const expected = listing.files.map((file) => file.path).sort();
  const bundled = (await listFiles(bundledCore)).map((file) => file.split(path.sep).join('/'));
  assert.ok(expected.includes('package.json'), 'npm pack must list the core package.json');
  assert.deepEqual(
    bundled,
    expected,
    `bundled core files differ from npm pack of extended-srs-core; ${stale}`,
  );
  for (const file of bundled) {
    const [a, b] = await Promise.all([
      fs.readFile(path.join(bundledCore, file)),
      fs.readFile(path.join(siblingCore, file)),
    ]);
    assert.ok(a.equals(b), `bundled core ${file} differs from extended-srs-core; ${stale}`);
  }
}

test(
  'the packed archive installs into an empty project and its command serves every tool',
  { timeout: 300_000 },
  async () => {
    const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'exsrs-package-'));
    const fx = await createSRSFixture({ files: sampleSRSFiles });
    try {
      assert.ok(
        !isInside(workspace, repositoryRoot),
        'the consumer project must not be able to resolve modules from this repository',
      );

      // 1. Pack the current sources and installed dependencies in a private build
      // directory. Start without dist so only prepack can provide the executable.
      const sourceRoot = path.join(workspace, 'source');
      const packSource = path.join(sourceRoot, 'mcp-server');
      await fs.mkdir(packSource, { recursive: true });
      await fs.symlink(siblingCore, path.join(sourceRoot, 'extended-srs-core'), 'junction');
      for (const entry of await fs.readdir(packageRoot)) {
        if (entry === 'dist' || entry === 'coverage') {
          continue;
        }
        await fs.cp(path.join(packageRoot, entry), path.join(packSource, entry), {
          recursive: true,
          verbatimSymlinks: true,
        });
      }
      const packDirectory = path.join(workspace, 'pack');
      await fs.mkdir(packDirectory);
      npm(['pack', '--pack-destination', packDirectory], packSource);
      const archives = (await fs.readdir(packDirectory)).filter((name) => name.endsWith('.tgz'));
      assert.equal(archives.length, 1, `expected one archive, found ${archives.join(', ')}`);

      // 2. Install the archive into an empty project.
      const consumer = path.join(workspace, 'consumer');
      await fs.mkdir(consumer);
      await fs.writeFile(
        path.join(consumer, 'package.json'),
        JSON.stringify({ name: 'exsrs-package-consumer', version: '0.0.0', private: true }),
      );
      npm(
        [
          'install',
          '--global=false',
          '--prefix',
          consumer,
          '--no-audit',
          '--no-fund',
          path.join(packDirectory, archives[0]),
        ],
        consumer,
      );

      const installed = path.join(consumer, 'node_modules', ...packageName.split('/'));
      const bundledCore = path.join(installed, 'node_modules', 'extended-srs-core');
      assert.ok(
        (await fs.lstat(bundledCore)).isDirectory(),
        'core must be bundled as a directory, not a link back to the source tree',
      );
      await assertBundledCoreIsCurrent(bundledCore);

      const bin = path.join(consumer, 'node_modules', '.bin', binName);
      assert.equal(
        await fs.realpath(bin),
        await fs.realpath(path.join(installed, 'dist', 'index.js')),
        'the command must point at the installed dist/index.js',
      );

      // 3. Start the installed command the way an MCP client does.
      const client = new Client(
        { name: 'extended-srs-package-e2e', version: '1.0.0' },
        { capabilities: {} },
      );
      const transport = new StdioClientTransport({
        command: bin,
        args: [],
        cwd: consumer,
        env: {
          ...cleanEnv(),
          EXTENDED_SRS_ROOT: fx.specRoot,
          EXTSRS_AUTO_COMMIT: 'true',
          AGENT_COMMUNICATION_URL: '',
        },
        stderr: 'pipe',
      });
      let stderr = '';
      transport.stderr?.on('data', (chunk) => {
        stderr += chunk;
      });

      try {
        await client.connect(transport);

        async function call(name, args = {}) {
          const result = await client.callTool({ name, arguments: args });
          assert.ok(!result.isError, `${name}: ${JSON.stringify(result)}\n${stderr}`);
          const report = JSON.parse(result.content[0].text);
          assert.equal(report.success, true, `${name}: ${JSON.stringify(report)}\n${stderr}`);
          return report;
        }

        const { tools } = await client.listTools();
        assert.deepEqual({ tools }, snapshot, 'installed tools differ from test/mcp-tools.json');

        // Bundled core and schemas, read from the installed location: the
        // sample omits fields the schema requires, which only a loaded schema
        // can report.
        const validation = await call('validate_extended_srs');
        assert.ok(
          validation.result.errors.some(
            (error) =>
              error.field === 'functional-requirements.requirements.0.acceptance_criteria' &&
              error.path === 'functional-requirements.md',
          ),
          JSON.stringify(validation.result.errors),
        );
        await call('get_project_state');

        // Mutation keeper, document storage and Git commit workers.
        const before = fx.git(['rev-list', '--count', 'HEAD']).trim();
        await call('set_element_status', { element_id: 'FR-001', new_status: 'tentative' });
        assert.match(await fx.readFile('functional-requirements.md'), /status: "?tentative"?/);
        assert.equal(Number(fx.git(['rev-list', '--count', 'HEAD']).trim()), Number(before) + 1);

        // Git read worker.
        const history = await call('get_status_history', { element_id: 'FR-001' });
        assert.deepEqual(
          history.history.map((entry) => entry.status),
          ['draft', 'tentative'],
        );

        // Review storage worker.
        const review = await call('submit_for_review', {
          element_id: 'FR-001',
          gate_type: 'content',
        });
        assert.equal(review.review_id, 1);
        const reviews = await call('get_review_history', { element_id: 'FR-001' });
        assert.deepEqual(
          reviews.reviews.map((entry) => entry.status),
          ['pending'],
        );
      } finally {
        await client.close();
      }
    } finally {
      await fx.cleanup();
      await fs.rm(workspace, { recursive: true, force: true });
    }
  },
);
