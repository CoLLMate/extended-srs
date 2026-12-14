// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AcceptanceScenario, GeneratedFeatureFile } from './types.ts';

function sanitizeFileSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatStepLines(keyword: 'Given' | 'When' | 'Then', items: readonly string[]): string[] {
  return items.map((text, index) => `    ${index === 0 ? keyword : 'And'} ${text}`);
}

/**
 * Generate deterministic Gherkin (.feature) files from SRS acceptance scenarios.
 * Each Scenario is tagged with `@<AC-ID>` so test execution and VerificationOutcome
 * bindings remain stable even when scenarios are reordered in srs.md.
 */
export function generateFeatureFiles(
  scenarios: readonly AcceptanceScenario[],
): GeneratedFeatureFile[] {
  const grouped = new Map<string, { useCaseName: string; items: AcceptanceScenario[] }>();
  for (const item of scenarios) {
    const existing = grouped.get(item.ucId);
    if (existing) {
      existing.items.push(item);
    } else {
      grouped.set(item.ucId, { useCaseName: item.useCaseName, items: [item] });
    }
  }

  const files: GeneratedFeatureFile[] = [];
  for (const [ucId, group] of grouped.entries()) {
    const lines: string[] = [`@${ucId}`, `Feature: ${group.useCaseName}`, ''];
    for (const sc of group.items) {
      lines.push(`  @${sc.id}`);
      lines.push(`  Scenario: ${sc.scenario}`);
      lines.push(...formatStepLines('Given', sc.givenSteps));
      lines.push(...formatStepLines('When', sc.whenSteps));
      lines.push(...formatStepLines('Then', sc.thenSteps));
      lines.push('');
    }
    files.push({
      ucId,
      fileName: `${sanitizeFileSegment(ucId) || 'use-case'}.feature`,
      content: `${lines.join('\n').trimEnd()}\n`,
      scenarioIds: group.items.map((i) => i.id),
    });
  }
  return files;
}

export function writeFeatureFiles(
  outDir: string,
  features: readonly GeneratedFeatureFile[],
): string[] {
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  for (const feature of features) {
    const filePath = join(outDir, feature.fileName);
    writeFileSync(filePath, feature.content, 'utf8');
    written.push(filePath);
  }
  return written;
}

/** Extract `@AC-...` scenario tags paired with their Scenario titles from a .feature text. */
export function parseFeatureScenarioTags(
  featureText: string,
): Array<{ tag: string; scenario: string }> {
  const lines = featureText.split(/\r?\n/);
  const result: Array<{ tag: string; scenario: string }> = [];
  let pendingTag: string | undefined;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('@AC-') || line.startsWith('@ac-')) {
      pendingTag = line.slice(1).split(/\s+/)[0];
    } else if (line.startsWith('Scenario:') && pendingTag) {
      result.push({
        tag: pendingTag,
        scenario: line.slice('Scenario:'.length).trim(),
      });
      pendingTag = undefined;
    }
  }
  return result;
}
