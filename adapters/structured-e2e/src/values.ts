// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { structuredE2E } from 'extended-srs-core/verification';
import type { Fields } from './types.ts';

export const check: typeof structuredE2E.check = structuredE2E.check;
export const { record, readNumber, hasAssertion, unique, checkReferences, walk } = structuredE2E;
export function resolveValues(value: unknown, prior: ReadonlyMap<string, unknown>) {
  return walk(value, (path) => {
    const { id, parts } = structuredE2E.parseRef(path, prior);
    let result = prior.get(id);
    for (const key of parts) {
      check(
        (record(result) || Array.isArray(result)) && Object.hasOwn(result, key),
        'Unresolved result field',
      );
      result = (result as Fields)[key];
    }
    check(result !== undefined, 'Missing operation result');
    return structuredClone(result);
  });
}

// Objects match their expected fields. Arrays always match cardinality, order and duplicates.
export function difference(actual: unknown, expected: unknown, path = '$'): string | undefined {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      return path;
    }
    for (const [i, item] of expected.entries()) {
      const diff = difference(actual[i], item, path + '[' + i + ']');
      if (diff) {
        return diff;
      }
    }
  } else if (record(expected)) {
    if (!record(actual)) {
      return path;
    }
    for (const [key, value] of Object.entries(expected)) {
      const field = path + '.' + key;
      if (!Object.hasOwn(actual, key)) {
        return field;
      }
      const diff = difference(actual[key], value, field);
      if (diff) {
        return diff;
      }
    }
  } else if (actual !== expected) {
    return path;
  }
  return undefined;
}
