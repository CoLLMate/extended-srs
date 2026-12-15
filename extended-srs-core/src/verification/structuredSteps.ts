// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export type Fields = Record<string, unknown>;
export type Observation = {
  id: string;
  observe: string;
  scope: Fields;
  expected: unknown;
  comparison: string;
  ordering?: string;
  field_rules?: Fields[];
};
export type Step = (
  { id: string; operation: string; input: Fields } | Observation | { id: string; fixture: string }
) & { precondition?: unknown };
export interface Definition {
  id: string;
  setup?: string[];
  steps: Step[];
}
export interface Scenario extends Definition {
  uc?: string;
  actor?: string;
  business_date?: string;
}

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) {
    throw new Error(message);
  }
}
export function record(x: unknown): x is Fields {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

// Node 24 supplies the original token to the JSON reviver. Reject silent loss
// of significant digits before a rounded value can become a test oracle.
function decimalParts(token: string) {
  const [coefficient, exponent] = token.toLowerCase().split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  const digits = (whole + fraction).replace(/^-?0*/, '');
  const significant = digits.replace(/0+$/, '');
  if (!significant) {
    return '0';
  }
  return (
    significant +
    'e' +
    (Number(exponent ?? 0) - fraction.length + digits.length - significant.length)
  );
}

export function readNumber(_key: string, value: unknown, context?: { source?: string }) {
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value)) ||
      (context?.source && decimalParts(context.source) !== decimalParts(String(value))))
  ) {
    throw new RangeError('Lossy JSON number');
  }
  return value;
}

export function hasAssertion(item: unknown): boolean {
  if (Array.isArray(item)) {
    return item.some(hasAssertion);
  }
  return (
    record(item) &&
    Object.entries(item).some(
      ([key, child]) =>
        ['expected', 'comparison', 'ordering', 'field_rules'].includes(key) || hasAssertion(child),
    )
  );
}
export function unique<T>(items: T[], key: (entry: T) => string, label: string) {
  const map = new Map<string, T>();
  for (const item of items) {
    const id = key(item);
    check(!map.has(id), 'Duplicate ' + label + ': ' + id);
    map.set(id, item);
  }
  return map;
}

export function walk(value: unknown, resolve: (path: string) => unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => walk(item, resolve));
  }
  if (!record(value)) {
    return value;
  }
  if (Object.prototype.hasOwnProperty.call(value, '$result')) {
    check(
      typeof value.$result === 'string' &&
        value.$result.length > 0 &&
        Object.keys(value).length === 1,
      'Invalid $result reference',
    );
    return resolve(value.$result);
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item, resolve)]));
}

export function parseRef(path: string, prior: ReadonlySet<string> | ReadonlyMap<string, unknown>) {
  let id = path;
  while (!prior.has(id) && id.includes('.')) {
    id = id.slice(0, id.lastIndexOf('.'));
  }
  const parts = id === path ? [] : path.slice(id.length + 1).split('.');
  check(id && prior.has(id) && !parts.includes(''), 'Missing or forward $result: ' + path);
  return { id, parts };
}

export function checkReferences(step: Step, prior: Set<string>) {
  if ('fixture' in step) {
    return;
  }
  const values = 'operation' in step ? [step.input] : [step.scope, step.expected];
  walk(values, (path) => parseRef(path, prior));
  if ('observe' in step && step.observe === 'operation.result') {
    const source = step.scope.step ?? step.scope.operation;
    check(
      typeof source === 'string' && prior.has(source),
      'Unknown operation result for ' + step.id,
    );
    // References inside a result may compare two fields or assert array length.
    check(
      !record(step.expected) || step.expected.$result !== source,
      'Self comparison for ' + step.id,
    );
  }
}
