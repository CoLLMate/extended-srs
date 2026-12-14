// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tools } from '../dist/protocol/tools.js';
import { resources } from '../dist/protocol/resources.js';

const skillPath = fileURLToPath(
  new URL('../../skills/extended-srs-verification/SKILL.md', import.meta.url),
);

function parseFrontmatter(markdown) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(markdown);
  assert.ok(match, 'SKILL.md must start with YAML frontmatter delimited by ---');
  const raw = match[1];
  const nameMatch = /^name:\s*(.+)$/m.exec(raw);
  const descMatch = /(?:^|\n)description:\s*([\s\S]*?)(?=\n[a-zA-Z0-9_-]+:|$)/.exec(raw);
  return {
    name: nameMatch ? nameMatch[1].trim() : '',
    description: descMatch ? descMatch[1].trim() : '',
    body: markdown.slice(match[0].length),
  };
}

test('Agent Skill SKILL.md has valid frontmatter and trigger phrases', () => {
  const content = readFileSync(skillPath, 'utf8');
  const { name, description } = parseFrontmatter(content);

  assert.equal(name, 'extended-srs-verification');
  assert.ok(description.length > 0, 'description must not be empty');
  assert.match(description, /SRS を検証して/);
  assert.match(description, /verify SRS/i);
});

test('Agent Skill SKILL.md references only existing MCP tool names and covers core verification tools', () => {
  const content = readFileSync(skillPath, 'utf8');
  const { body } = parseFrontmatter(content);

  const actualToolNames = new Set(tools.map((tool) => tool.name));
  const toolLikeTokens = new Set();
  const backtickRe = /`([a-z]+_[a-z_]+)`/g;
  for (const match of body.matchAll(backtickRe)) {
    const token = match[1];
    if (/^(validate|get|check|submit|approve|reject|set|record|inspect)_/.test(token)) {
      toolLikeTokens.add(token);
    }
  }

  assert.ok(toolLikeTokens.size > 0, 'SKILL.md must reference MCP tools');
  for (const token of toolLikeTokens) {
    assert.ok(actualToolNames.has(token), `SKILL.md references unknown MCP tool: ${token}`);
  }

  for (const requiredTool of [
    'validate_extended_srs',
    'get_verification_gaps',
    'get_verification_coverage',
    'record_verification',
    'inspect_formal_traceability',
    'submit_for_review',
    'approve_review',
  ]) {
    assert.ok(
      toolLikeTokens.has(requiredTool),
      `SKILL.md must reference required MCP tool: ${requiredTool}`,
    );
  }
});

test('Agent Skill SKILL.md references only existing MCP guide resources and covers all guides', () => {
  const content = readFileSync(skillPath, 'utf8');
  const { body } = parseFrontmatter(content);

  const actualResourceUris = new Set(resources.map((resource) => resource.uri));
  const referencedUris = new Set();
  const uriRe = /`(extended-srs:\/\/[^`\s*]+)`/g;
  for (const match of body.matchAll(uriRe)) {
    referencedUris.add(match[1]);
  }

  assert.ok(referencedUris.size > 0, 'SKILL.md must reference MCP guide resources');
  for (const uri of referencedUris) {
    assert.ok(actualResourceUris.has(uri), `SKILL.md references unknown MCP resource URI: ${uri}`);
  }

  for (const actualUri of actualResourceUris) {
    assert.ok(
      referencedUris.has(actualUri),
      `SKILL.md is missing reference to MCP guide resource: ${actualUri}`,
    );
  }
});

test('Agent Skill SKILL.md covers greenfield loop, brownfield two-stage flow, and safety guards', () => {
  const content = readFileSync(skillPath, 'utf8');
  const { body } = parseFrontmatter(content);

  assert.match(body, /グリーンフィールド/);
  assert.match(body, /ブラウンフィールド/);
  assert.match(body, /Stage A/);
  assert.match(body, /Stage B/);
  assert.match(body, /否定対照/);
  assert.match(body, /sorry/);
});
