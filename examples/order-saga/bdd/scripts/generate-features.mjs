#!/usr/bin/env node
// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * Generates deterministic Gherkin `.feature` files from the
 * `<!--@srs: use-cases: ... @srs-->` blocks in `examples/order-saga/srs.md`.
 *
 * Usage:
 *   node scripts/generate-features.mjs          # write features/*.feature
 *   node scripts/generate-features.mjs --check  # fail if files drift from srs.md
 */

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BDD_DIR = resolve(__dirname, '..');
const SRS_PATH = resolve(BDD_DIR, '..', 'srs.md');
const FEATURES_DIR = join(BDD_DIR, 'features');

const CHECK_MODE = process.argv.includes('--check');

function extractUseCases(markdown) {
  const blockRe = /<!--@srs:\s*use-cases:[^\n]*\n([\s\S]*?)@srs-->/g;
  const useCases = [];
  let match;
  while ((match = blockRe.exec(markdown)) !== null) {
    const parsed = parseYaml(match[1]);
    if (!parsed || typeof parsed !== 'object' || !parsed.uc_id) {
      continue;
    }
    if (!Array.isArray(parsed.acceptance_criteria) || parsed.acceptance_criteria.length === 0) {
      continue;
    }
    useCases.push(parsed);
  }
  return useCases;
}

function formatTagId(ucId, index) {
  const compact = String(ucId).replace(/[^A-Za-z0-9]/g, '');
  const num = String(index + 1).padStart(2, '0');
  return `@AC-${compact}-${num}`;
}

function renderFeature(uc) {
  const lines = [];
  lines.push('# Auto-generated from examples/order-saga/srs.md (do not edit by hand).');
  lines.push('# Regenerate with: node examples/order-saga/bdd/scripts/generate-features.mjs');
  lines.push('');
  lines.push(`@${uc.uc_id}`);
  lines.push(`Feature: ${uc.uc_id} ${uc.name}`);

  if (typeof uc.description === 'string' && uc.description.trim().length > 0) {
    for (const descLine of uc.description.trim().split('\n')) {
      lines.push(`  ${descLine.trim()}`);
    }
  }

  for (let i = 0; i < uc.acceptance_criteria.length; i++) {
    const ac = uc.acceptance_criteria[i];
    const tag = formatTagId(uc.uc_id, i);
    lines.push('');
    lines.push(`  ${tag}`);
    lines.push(`  Scenario: ${ac.scenario}`);

    const emitSteps = (keyword, items) => {
      if (!Array.isArray(items)) {
        return;
      }
      for (let j = 0; j < items.length; j++) {
        const kw = j === 0 ? keyword : 'And';
        lines.push(`    ${kw} ${items[j]}`);
      }
    };

    emitSteps('Given', ac.given);
    emitSteps('When', ac.when);
    emitSteps('Then', ac.then);
  }

  lines.push('');
  return lines.join('\n');
}

function main() {
  const srsContent = readFileSync(SRS_PATH, 'utf8');
  const useCases = extractUseCases(srsContent);

  if (useCases.length === 0) {
    console.error(`ERROR: No use-cases with acceptance_criteria found in ${SRS_PATH}`);
    process.exit(1);
  }

  let totalScenarios = 0;
  let drifted = false;

  if (!CHECK_MODE) {
    mkdirSync(FEATURES_DIR, { recursive: true });
  }

  for (const uc of useCases) {
    const filename = `${String(uc.uc_id).toLowerCase()}.feature`;
    const outPath = join(FEATURES_DIR, filename);
    const rendered = renderFeature(uc);
    totalScenarios += uc.acceptance_criteria.length;

    if (CHECK_MODE) {
      if (!existsSync(outPath)) {
        console.error(`DRIFT: missing generated feature file ${outPath}`);
        drifted = true;
        continue;
      }
      const existing = readFileSync(outPath, 'utf8');
      if (existing !== rendered) {
        console.error(`DRIFT: ${outPath} is out of date with ${SRS_PATH}`);
        drifted = true;
      }
    } else {
      writeFileSync(outPath, rendered, 'utf8');
      console.log(`Generated ${filename} (${uc.acceptance_criteria.length} scenarios)`);
    }
  }

  if (CHECK_MODE) {
    if (drifted) {
      console.error(
        'Run `node examples/order-saga/bdd/scripts/generate-features.mjs` to regenerate.',
      );
      process.exit(1);
    }
    console.log(`OK: ${useCases.length} feature files (${totalScenarios} scenarios) match srs.md`);
  } else {
    console.log(`Total: ${useCases.length} feature files, ${totalScenarios} scenarios`);
  }
}

main();
