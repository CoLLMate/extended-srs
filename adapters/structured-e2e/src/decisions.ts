// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export function acceptsInput(declared: boolean, assertion: boolean): boolean {
  return declared && !assertion;
}

export function remember(previous: boolean, setup: boolean, happened: boolean): boolean {
  return previous || (!setup && happened);
}

export function invalidAfter(
  previous: boolean,
  setup: boolean,
  required: boolean,
  supplied: boolean,
  same: boolean,
): boolean {
  if (previous || setup) {
    return previous;
  }
  if (supplied) {
    return !same;
  }
  return required;
}

export function verdict(
  seen: boolean,
  bad: boolean,
  read: boolean,
  control: boolean,
  named: boolean,
  other: boolean,
): string {
  if (!seen || bad || !read) {
    return 'inconclusive';
  }
  if (control && other) {
    return 'inconclusive';
  }
  if (named || other) {
    return 'failed';
  }
  return 'passed';
}

export function finish(
  stopped: boolean,
  teardown: boolean,
  blocked: boolean,
  crashed: boolean,
  score: string,
): string {
  if (teardown) {
    return 'error';
  }
  if (stopped || blocked) {
    return 'not_run';
  }
  if (crashed) {
    return 'error';
  }
  return score;
}
