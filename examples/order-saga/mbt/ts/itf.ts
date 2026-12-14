// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Reading the ITF traces that `quint run --mbt` writes, and the trace set they come from.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A plain JSON value: what an ITF value decodes to. */
export type Plain = null | boolean | number | string | Plain[] | { [key: string]: Plain };

/** The `mbt/` directory. */
export const MBT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

/** One row of `trace-set.json`: the arguments of one `quint run`. */
export type TraceRow = {
  name: string;
  step: string;
  seed: string;
  samples: number;
  maxSteps: number;
};

export type TraceSet = { spec: string; main: string; rows: TraceRow[] };

export function loadTraceSet(): TraceSet {
  return JSON.parse(readFileSync(join(MBT_DIR, 'trace-set.json'), 'utf8')) as TraceSet;
}

export function rowDir(row: TraceRow): string {
  return join(MBT_DIR, 'traces', row.name);
}

/**
 * Decodes an ITF value: `#bigint` to a number, `#map` to an object, `#set` to a sorted array,
 * a variant without a payload to its tag.
 */
export function decode(v: unknown): Plain {
  if (v === null || typeof v !== 'object') {
    return v as Plain;
  }
  if (Array.isArray(v)) {
    return v.map(decode);
  }
  const o = v as Record<string, unknown>;
  if ('#bigint' in o) {
    return Number(o['#bigint']);
  }
  if ('#map' in o) {
    const out: { [key: string]: Plain } = {};
    for (const [k, x] of o['#map'] as [unknown, unknown][]) {
      out[String(decode(k))] = decode(x);
    }
    return out;
  }
  if ('#set' in o) {
    return sortedByCanon((o['#set'] as unknown[]).map(decode));
  }
  if ('#tup' in o) {
    return (o['#tup'] as unknown[]).map(decode);
  }
  if ('tag' in o && 'value' in o && Object.keys(o).length === 2) {
    const value = decode(o.value);
    if (Array.isArray(value) && value.length === 0) {
      return o.tag as string;
    }
    return { tag: o.tag as string, value };
  }
  const out: { [key: string]: Plain } = {};
  for (const [k, x] of Object.entries(o)) {
    out[k] = decode(x);
  }
  return out;
}

/** JSON with sorted object keys: equal plain values have equal strings. */
export function canon(v: Plain): string {
  if (v === null || typeof v !== 'object') {
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) {
    return `[${v.map(canon).join(',')}]`;
  }
  const keys = Object.keys(v).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
}

export function sortedByCanon(xs: Plain[]): Plain[] {
  return xs
    .map((x) => [canon(x), x] as const)
    .sort(([a], [b]) => Number(a > b) - Number(a < b))
    .map(([, x]) => x);
}

/** One state of a trace: the action that led to it, its nondeterministic picks and the world. */
export type TraceState = {
  action: string;
  picks: { [name: string]: Plain };
  world: Plain;
};

export type Trace = { file: string; states: TraceState[] };

/** The raw states of a trace file, without the `#meta` that carries a timestamp. */
function rawStates(file: string): unknown[] {
  return (JSON.parse(readFileSync(file, 'utf8')) as { states: unknown[] }).states;
}

export function traceFiles(row: TraceRow): string[] {
  const dir = rowDir(row);
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir)
    .filter((f) => f.endsWith('.itf.json'))
    .sort((a, b) => seqOf(a) - seqOf(b))
    .map((f) => join(dir, f));
}

function seqOf(file: string): number {
  return Number(/_(\d+)\.itf\.json$/.exec(file)?.[1] ?? -1);
}

/** Picks are `Some(v)` or `None`; `None` is dropped. */
function decodePicks(p: unknown): { [name: string]: Plain } {
  const out: { [name: string]: Plain } = {};
  for (const [k, v] of Object.entries(decode(p) as { [key: string]: Plain })) {
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && v.tag === 'Some') {
      out[k] = v.value;
    }
  }
  return out;
}

export function readTrace(file: string, main: string): Trace {
  const worldVar = `${main}::order_saga::world`;
  const states = rawStates(file).map((s) => {
    const r = s as Record<string, unknown>;
    return {
      action: r['mbt::actionTaken'] as string,
      picks: decodePicks(r['mbt::nondetPicks']),
      world: decode(r[worldVar]),
    };
  });
  return { file, states };
}

/** The digest of a row's traces: the states of every file in order, `#meta` left out. */
export function rowDigest(files: string[]): string {
  const h = createHash('sha256');
  for (const f of files) {
    h.update(canon(decode(rawStates(f))));
    h.update('\n');
  }
  return h.digest('hex');
}

/** What `trace-manifest.json` records per row. */
export type RowManifest = {
  traces: number;
  states: number;
  digest: string;
  actions: { [action: string]: number };
};

export function summarize(row: TraceRow, main: string): RowManifest {
  const files = traceFiles(row);
  const actions: { [action: string]: number } = {};
  let states = 0;
  for (const f of files) {
    for (const s of readTrace(f, main).states) {
      actions[s.action] = (actions[s.action] ?? 0) + 1;
      states += 1;
    }
  }
  const sorted: { [action: string]: number } = {};
  for (const k of Object.keys(actions).sort()) {
    sorted[k] = actions[k];
  }
  return { traces: files.length, states, digest: rowDigest(files), actions: sorted };
}

export function loadManifest(): { [row: string]: RowManifest } {
  return JSON.parse(readFileSync(join(MBT_DIR, 'trace-manifest.json'), 'utf8')) as {
    [row: string]: RowManifest;
  };
}
