// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export function allowedRelativePath(
  absolute: boolean,
  invalidCharacter: boolean,
  parts: string[],
): boolean {
  return !absolute && !invalidCharacter && parts.length > 0 && !parts.includes('..');
}

export function entryDisposition(symlink: boolean, directory: boolean, last: boolean): string {
  if (symlink) {
    return 'unsafe';
  }
  if (last) {
    return 'ok';
  }
  return directory ? 'continue' : 'missing';
}

export function validComponent(component: string): boolean {
  return (
    component !== '' &&
    component !== '.' &&
    component !== '..' &&
    !component.includes('/') &&
    !component.includes('\\') &&
    !component.includes('\0')
  );
}

export function evidenceWritePath(errors: number, directory: string[], filename: string): string {
  if (
    errors !== 0 ||
    directory.length === 0 ||
    !validComponent(filename) ||
    !directory.every((segment) => validComponent(segment))
  ) {
    return '';
  }
  return directory.reduce((base, segment) => base + segment + '/', '') + filename;
}
