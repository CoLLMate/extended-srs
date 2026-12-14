// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import * as YAML from 'yaml';
import { parseYamlDocument } from '../parsing/yamlDocument';
import { extractYAMLBlocks, parseYAMLBlock, type YAMLBlock } from '../parsing/yamlParser';
import { ExtendedSRSTreeManager } from '../tree/manager';
import { containsElementById, findElementStatus, ID_FIELDS } from './elementSearch';
import {
  assertLifecycleTransition,
  approvalTarget,
  rejectionTarget,
  type LifecycleContext,
} from './lifecycle';
import { SRSRuleError } from './errors';
import { getProjectState } from './project';

export interface RuleDocument {
  path: string;
  content: string;
}
export interface LifecycleRequest {
  element_id: string;
  action?: 'set' | 'approve' | 'reject';
  new_status?: string;
  reason?: string;
}
export interface StatusChange {
  element_id: string;
  previous_status: string;
  new_status: string;
  file: string;
  original: string;
  content: string;
  no_op: boolean;
}

/** Documents must be in aggregation order (entry, manifest.files, then block order). */
export function planElementStatusChange(
  documents: readonly RuleDocument[],
  request: LifecycleRequest,
  context: LifecycleContext = {},
): StatusChange {
  const transition = authorizeDocumentTransition(documents, request, context);
  const { element_id: id, new_status: target } = transition;
  for (const file of [...documents].reverse()) {
    for (const block of extractYAMLBlocks(file.content).reverse()) {
      const parsed = parseYAMLBlock(block);
      if (parsed.error || !containsElementById(parsed.data, id)) {
        continue;
      }
      const base = {
        element_id: id,
        previous_status: transition.previous_status,
        new_status: target,
        file: file.path,
        original: file.content,
        content: file.content,
        no_op: transition.previous_status === target,
      };
      if (base.no_op) {
        return base;
      }
      for (const content of rewrittenStatusDocuments(file.content, id, target, block)) {
        const change = { ...base, content };
        const preview = documentData(
          documents.map((document) =>
            document.path === change.file
              ? { path: change.file, content: change.content }
              : document,
          ),
        );
        const observed = observeElement(preview, change.element_id);
        if (
          observed.listed === transition.listed &&
          observed.status === change.new_status &&
          observed.frame === transition.frame
        ) {
          return change;
        }
      }
    }
  }
  throw new SRSRuleError(`Cannot safely update the effective definition of "${id}"`);
}

function documentData(documents: readonly RuleDocument[]) {
  const tree = new ExtendedSRSTreeManager();
  tree.loadDocuments(documents.map((file) => ({ filepath: file.path, content: file.content })));
  return tree.getTree().data;
}

function observeElement(data: unknown, id: string) {
  const matches = getProjectState(data).elements.filter((element) => element.element_id === id);
  if (matches.length > 1) {
    throw new SRSRuleError(
      `Cannot safely update the effective definition of "${id}": multiple project elements match`,
    );
  }
  const found = matches[0];
  return {
    listed: found !== undefined,
    status: found?.status ?? findElementStatus(data, id),
    frame: documentWithoutElementStatus(data, id),
  };
}

/** Compare the effective SRS on both sides of a change, including YAML alias expansion. */
function documentWithoutElementStatus(data: unknown, elementId: string) {
  return JSON.stringify(data, function (this: Record<string, unknown>, key, value) {
    if (key === 'status' && ID_FIELDS.some((field) => this[field] === elementId)) {
      return undefined;
    }
    return value;
  });
}

function authorizeDocumentTransition(
  documents: readonly RuleDocument[],
  request: LifecycleRequest,
  context: LifecycleContext,
) {
  const data = documentData(documents);
  const id = request.element_id;
  if (!containsElementById(data, id)) {
    throw new SRSRuleError(`Element "${id}" is not defined by any SRS document`);
  }
  const observed = observeElement(data, id);
  const previous = observed.status ?? 'draft';
  let target: string;
  if (request.action === 'approve') {
    target = approvalTarget(previous);
  } else if (request.action === 'reject') {
    target = rejectionTarget(previous, request.reason ?? '');
  } else {
    target = request.new_status ?? '';
  }
  assertLifecycleTransition(data, id, previous, target, request.reason, context);
  return {
    element_id: id,
    previous_status: previous,
    new_status: target,
    listed: observed.listed,
    frame: observed.frame,
  };
}

/** A block can contain extension metadata with the same ID as a public element. */
function* rewrittenStatusDocuments(
  content: string,
  elementId: string,
  newStatus: string,
  block: YAMLBlock,
) {
  const doc = parseYamlDocument(block.content);
  const definitions: YAML.YAMLMap[] = [];
  YAML.visit(doc, {
    Map(_key, node) {
      if (ID_FIELDS.some((field) => node.get(field) === elementId)) {
        definitions.push(node);
      }
    },
  });
  const lines = content.split('\n');
  const before = lines.slice(0, block.yamlStartLine);
  const after = lines.slice(block.yamlEndLine + 1);
  for (const definition of definitions) {
    const hadStatus = definition.has('status');
    const status = definition.get('status', true);
    const previous = YAML.isScalar(status) ? status.value : status;
    if (YAML.isScalar(status)) {
      status.value = newStatus;
    } else {
      definition.set('status', newStatus);
    }
    const rendered = doc.toString().replace(/\n$/, '');
    // Restore the original node before checking the next candidate. Only the
    // returned candidate may change, including its scalar style and comments.
    if (YAML.isScalar(status)) {
      status.value = previous;
    } else if (hadStatus) {
      definition.set('status', status);
    } else {
      definition.delete('status');
    }
    yield [...before, rendered, ...after].join('\n');
  }
}
