// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadStructuredSuite } from '../src/index.ts';
import { difference, readNumber } from '../src/values.ts';

test('reject a lossy JSON oracle before rounding can hide a difference', () => {
  assert.equal(JSON.parse('0.0100', readNumber), 0.01);
  assert.equal(JSON.parse('1e3', readNumber), 1000);
  for (const raw of ['9007199254740993', '0.10000000000000001', '1e999', '1e-999']) {
    assert.throws(() => JSON.parse(raw, readNumber), /Lossy/);
  }
});

const source = join(import.meta.dirname, '../example-in-process');

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), 'structured-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(source, root, { recursive: true });
  return {
    root,
    load: () => loadStructuredSuite({ root, suiteId: 'reservations' }),
    async edit(file, modify) {
      const path = join(root, file + '.json');
      const json = JSON.parse(await readFile(join(source, file + '.json'), 'utf8'));
      modify(json);
      await writeFile(path, JSON.stringify(json));
    },
  };
}

test('reject invalid AC mappings, references, ambiguous steps and unlisted cases', async (t) => {
  const { edit, load } = await project(t);
  for (const [change, reason] of [
    [
      (i) => {
        i.scenarios[1].ref = 'AC-UNKNOWN';
      },
      /inconsistent AC/,
    ],
    [
      (i) => {
        i.scenarios[1].ref = 'AC-UC001-01';
      },
      /Duplicate AC/,
    ],
    [
      (i) => {
        i.scenarios.pop();
      },
      /Unindexed/,
    ],
    [
      (i) => {
        i.scenarios[0].file = '../cases.json';
      },
      /Unsafe/,
    ],
    [
      (i) => {
        i.scenarios[0].uc = 'UC-999';
      },
      /inconsistent AC/,
    ],
    [
      (i) => {
        i.scenarios[0].id = 'missing';
      },
      /inconsistent AC|misplaced/,
    ],
  ]) {
    await edit('index', change);
    await assert.rejects(load(), reason);
  }
  await edit('index', () => {});
  for (const [change, reason] of [
    [
      (s) => {
        s[0].input.sku = { $result: 'reserve.sku' };
      },
      /forward/,
    ],
    [
      (s) => {
        s[0].operation = 'other';
      },
      /Unknown operation/,
    ],
    [
      (s) => {
        s[1].observe = 'other';
      },
      /Unknown observation/,
    ],
    [
      (s) => {
        s[0].id = 'before';
      },
      /Duplicate/,
    ],
    [
      (s) => {
        s[0].observe = 'inventory.get';
      },
      /cases.json/,
    ],
    [
      (s) => {
        s[3].expected = { $result: 'reserve' };
      },
      /Self comparison/,
    ],
    [
      (s) => {
        s[1].expected = { $result: 'reset' };
      },
      /forward/,
    ],
    [
      (s) => {
        s.splice(1);
      },
      /No assertion/,
    ],
  ]) {
    await edit('cases', (json) => change(json.scenarios[0].steps));
    await assert.rejects(load(), reason);
  }
});

test('reject cyclic or missing prerequisites and symlinks within the root', async (t) => {
  const { root, edit, load } = await project(t);
  await edit('empty', (doc) => {
    doc.steps.push({ id: 'again', fixture: 'empty' });
  });
  await assert.rejects(load(), /cycle/);
  await edit('empty', (doc) => {
    doc.setup = ['missing'];
  });
  await assert.rejects(load(), /Missing fixture/);
  await symlink('empty.json', join(root, 'link.json'));
  await edit('index', (doc) => {
    doc.fixture_files.empty = 'link.json';
  });
  await assert.rejects(load(), /Symlink/);
});

test('expected fields preserve types, sequence length, order, duplicates and decimal text', () => {
  assert.equal(difference({ x: 1, y: 2 }, { x: 1 }), undefined);
  assert.equal(difference({}, { x: null }), '$.x');
  for (const [a, b] of [
    [null, ''],
    ['', 0],
    [0, null],
    ['1.000000000000000001', '1.000000000000000002'],
    [[1, 1], [1]],
    [
      [1, 2],
      [2, 1],
    ],
    [
      [1, 2],
      [1, 1],
    ],
  ]) {
    assert.ok(difference(a, b));
  }
});
