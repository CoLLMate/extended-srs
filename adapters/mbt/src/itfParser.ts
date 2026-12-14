// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import * as fs from 'node:fs/promises';
import type { ItfState, ItfTrace } from './types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Decode an Informal Trace Format (ITF) value into plain JavaScript values:
 * - `{ "#bigint": "123" }` -> `123` (number when safe integer, otherwise string)
 * - `{ "#set": [...] }` -> decoded array
 * - `{ "#tup": [...] }` -> decoded array
 * - `{ "#map": [[k, v], ...] }` -> plain object (when keys are primitive) or array of pairs
 * - `{ "tag": "...", "value": ... }` -> `{ tag, value: decodeItfValue(value) }`
 */
export function decodeItfValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(decodeItfValue);
  }
  if (!isRecord(value)) {
    return value;
  }

  if (typeof value['#bigint'] === 'string') {
    const parsed = Number(value['#bigint']);
    return Number.isSafeInteger(parsed) ? parsed : value['#bigint'];
  }
  if (Array.isArray(value['#set'])) {
    return value['#set'].map(decodeItfValue);
  }
  if (Array.isArray(value['#tup'])) {
    return value['#tup'].map(decodeItfValue);
  }
  if (Array.isArray(value['#map'])) {
    const entries = value['#map'] as unknown[];
    const allPrimitiveKeys = entries.every(
      (entry) =>
        Array.isArray(entry) &&
        entry.length === 2 &&
        (typeof entry[0] === 'string' ||
          typeof entry[0] === 'number' ||
          typeof entry[0] === 'boolean' ||
          (isRecord(entry[0]) && typeof entry[0]['#bigint'] === 'string')),
    );
    if (allPrimitiveKeys) {
      const obj: Record<string, unknown> = {};
      for (const entry of entries as [unknown, unknown][]) {
        const k = String(decodeItfValue(entry[0]));
        obj[k] = decodeItfValue(entry[1]);
      }
      return obj;
    }
    return entries.map((entry) =>
      Array.isArray(entry) ? entry.map(decodeItfValue) : decodeItfValue(entry),
    );
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = decodeItfValue(v);
  }
  return out;
}

/** Parse a raw ITF JSON object into a normalized `ItfTrace`. */
export function parseItfJson(raw: unknown, sourcePath = '<memory>'): ItfTrace {
  if (!isRecord(raw) || !Array.isArray(raw.states)) {
    throw new Error(`Invalid ITF JSON in "${sourcePath}": missing states array`);
  }
  const vars = Array.isArray(raw.vars)
    ? raw.vars.filter((v): v is string => typeof v === 'string')
    : [];

  const states: ItfState[] = raw.states.map((s, idx) => {
    if (!isRecord(s)) {
      throw new Error(`Invalid ITF state at index ${idx} in "${sourcePath}"`);
    }
    const meta = isRecord(s['#meta']) ? (s['#meta'] as Record<string, unknown>) : undefined;
    const values: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === '#meta') {
        continue;
      }
      values[k] = decodeItfValue(v);
    }
    return { ...(meta ? { meta } : {}), values };
  });

  return { sourcePath, vars, states };
}

/** Read and parse an `.itf.json` file from disk. */
export async function loadItfTraceFile(filePath: string): Promise<ItfTrace> {
  const raw = JSON.parse(await fs.readFile(filePath, 'utf8')) as unknown;
  return parseItfJson(raw, filePath);
}
