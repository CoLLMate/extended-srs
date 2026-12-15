// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { expect, it } from 'vitest';
import { extractYAMLBlocks } from '../src';

it('preserves indentation, content lines and empty blocks when trimming delimiter whitespace', () => {
  const markdown = [
    '# Example',
    '<!--@srs',
    '  child:',
    '    value: "x " \t',
    '  \u3000@srs-->',
    '<!--@srs: use-cases: list[0]',
    '  name: "a  b"  ',
    '\t@srs-->',
    '<!--@srs',
    '   @srs-->',
    '<!--@srs: verification-policy',
    '  @srs-->',
  ].join('\r\n');
  expect(extractYAMLBlocks(markdown)).toMatchObject([
    {
      content: '  child:\r\n    value: "x "',
      startLine: 1,
      endLine: 4,
      yamlStartLine: 2,
      yamlEndLine: 3,
    },
    { content: '\n', startLine: 8, endLine: 9 },
    { content: '  name: "a  b"', startLine: 5, endLine: 7, yamlStartLine: 6, yamlEndLine: 6 },
    { content: '', startLine: 10, endLine: 11 },
  ]);
});
