// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import {
  normalizeSrsForVerification,
  structuredE2E,
  validateVerificationPolicy,
  type NormalizedAcceptanceCriterion,
} from 'extended-srs-core/verification';
import { core } from '../core.js';
import { readDocument, readDocuments } from '../io/documentStorage.js';
import { aggregateDocuments } from '../io/project.js';
import { withStorageRoot, type StoragePath } from '../io/storageRoot.js';

interface Filters {
  suite_id?: string;
  ref?: string;
}
type Suite = Awaited<ReturnType<typeof structuredE2E.resolveSuite<NormalizedAcceptanceCriterion>>>;

function digest(value: unknown) {
  return 'sha256:' + createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

// Keep references in position. Each reachable fixture is returned once even in a diamond.
function fixtureDefinitions(scenario: structuredE2E.Scenario, suite: Suite) {
  const seen = new Set<string>();
  function visit(def: structuredE2E.Definition) {
    function include(id: string) {
      if (!seen.has(id)) {
        seen.add(id);
        visit(suite.fixtures.get(id)!);
      }
    }
    for (const id of def.setup ?? []) {
      include(id);
    }
    for (const step of def.steps) {
      if ('fixture' in step) {
        include(step.fixture);
      }
      // An external runner can interpret an operation as a fixture alias.
      // Bind its possible definition without silently replacing the operation.
      if (
        'operation' in step &&
        typeof step.input.fixture_id === 'string' &&
        suite.fixtures.has(step.input.fixture_id)
      ) {
        include(step.input.fixture_id);
      }
    }
  }
  visit(scenario);
  return Array.from(seen, (id) => ({
    file: suite.fixtureFiles.get(id)!,
    definition: suite.fixtures.get(id)!,
  }));
}

const phases = ['given', 'when', 'then'] as const;

function scenarioClauses(stepsFor: (phase: (typeof phases)[number]) => unknown) {
  return Object.fromEntries(phases.map((phase) => [phase, stepsFor(phase)]));
}

function original(ac: NormalizedAcceptanceCriterion) {
  return {
    uc_id: ac.ucId,
    use_case: ac.useCaseName,
    scenario: ac.scenario,
    ...scenarioClauses((phase) => ac[`${phase}Steps`]),
    flow_path: ac.flowPath,
  };
}

// The schema permits criteria without IDs. The normalized verification list only
// contains addressable ones, so retain the others for an unfiltered review.
function unaddressedCriteria(normalized: ReturnType<typeof normalizeSrsForVerification>) {
  return normalized.useCases.flatMap((uc) => {
    const criteria = uc.raw.acceptance_criteria;
    if (!Array.isArray(criteria)) {
      return [];
    }
    return criteria.flatMap((ac: unknown, index: number) => {
      if (
        !structuredE2E.record(ac) ||
        [ac.id, ac.ac_id].some((id) => typeof id === 'string' && id.trim())
      ) {
        return [];
      }
      return [
        {
          ref: null,
          status: 'unmapped' as const,
          reason: 'missing_id',
          srs: {
            uc_id: uc.id,
            use_case: uc.name,
            criterion_index: index,
            scenario: ac.scenario ?? ac.description ?? ac.criteria,
            ...scenarioClauses((phase) => ac[phase]),
            flow_path: ac.flow_path,
          },
        },
      ];
    });
  });
}

async function resolveProject(
  root: StoragePath,
  normalized: ReturnType<typeof normalizeSrsForVerification>,
  filters: Filters,
  elementId?: string,
) {
  const criteria = normalized.acceptanceCriteria;
  const policy = normalized.verificationPolicy;
  const hashes = new Map<string, string>();
  const items: Array<{
    ref: string;
    status: 'matched' | 'unmapped';
    srs: ReturnType<typeof original>;
    suite_id?: string;
    mapping?: object;
    scenario?: structuredE2E.Scenario;
    fixtures?: ReturnType<typeof fixtureDefinitions>;
  }> = [];
  if (elementId && !criteria.some((ac) => ac.ucId === elementId)) {
    return { hashes, items };
  }
  if (policy?.e2e !== undefined) {
    const issues = validateVerificationPolicy(policy);
    if (issues.length) {
      throw new Error(issues.map((d) => d.message).join(', '));
    }
  }
  const suites = policy?.e2e?.suites ?? [];
  if (filters.suite_id && !suites.some((s) => s.id === filters.suite_id)) {
    throw new Error('Unknown E2E suite: ' + filters.suite_id);
  }
  const acs = structuredE2E.unique(criteria, (ac) => ac.id, 'AC ID');
  if (filters.ref && !acs.has(filters.ref)) {
    throw new Error('Unknown acceptance criterion: ' + filters.ref);
  }

  const sources = new Map<string, string>();
  async function read(file: string) {
    let content = sources.get(file);
    if (content === undefined) {
      try {
        content = (await readDocument(root, file)).content;
      } catch {
        throw new Error('Missing or unsafe E2E file: ' + file);
      }
      sources.set(file, content);
    }
    return content;
  }

  // Filtering changes the presentation only. The review covers every mapping of the UC.
  const subjects = new Map<string, string[]>();
  const mapped = new Set<string>();
  for (const declaration of suites) {
    const suite = await structuredE2E.resolveSuite(declaration, criteria, read);
    const dictionary = digest(suite.dictionary);
    for (const { ac, scenario, file, row } of suite.plans) {
      if (elementId && elementId !== ac.ucId) {
        continue;
      }
      const fixtures = fixtureDefinitions(scenario, suite);
      const group = subjects.get(ac.ucId) ?? [];
      group.push(digest({ declaration, dictionary, row, file, scenario, fixtures }));
      subjects.set(ac.ucId, group);
      if (
        elementId ||
        (filters.suite_id && filters.suite_id !== declaration.id) ||
        (filters.ref && filters.ref !== ac.id)
      ) {
        continue;
      }
      mapped.add(ac.id);
      items.push({
        ref: ac.id,
        status: 'matched',
        srs: original(ac),
        suite_id: declaration.id,
        mapping: {
          index: declaration.index,
          operations: declaration.operations,
          file,
          row,
          ref_prefix: declaration.ref_prefix,
        },
        scenario,
        fixtures,
      });
    }
  }
  for (const uc of normalized.useCases) {
    const mappings = subjects.get(uc.id);
    if (mappings) {
      hashes.set(uc.id, digest({ uc: uc.id, criteria: uc.raw.acceptance_criteria, mappings }));
    }
  }
  if (!elementId) {
    for (const ac of criteria) {
      if (!mapped.has(ac.id) && (!filters.ref || filters.ref === ac.id)) {
        items.push({ ref: ac.id, status: 'unmapped', srs: original(ac) });
      }
    }
  }
  return { hashes, items };
}

export async function e2eReviewHashes(root: StoragePath, srs: unknown, elementId?: string) {
  const normalized = normalizeSrsForVerification(srs);
  if (normalized.verificationPolicy?.e2e === undefined) {
    return undefined;
  }
  return withStorageRoot(
    root,
    async (pinned) => (await resolveProject(pinned, normalized, {}, elementId)).hashes,
  );
}

export async function handleInspectE2ETraceability(projectPath: string, args: Filters) {
  for (const [key, value] of Object.entries(args)) {
    if (!['suite_id', 'ref'].includes(key) || typeof value !== 'string' || !value.trim()) {
      throw new Error('Invalid E2E filter: ' + key);
    }
  }
  return withStorageRoot(projectPath, async (root) => {
    const project = await aggregateDocuments(await readDocuments(root));
    const { aggregate } = project;
    if (
      !aggregate.validation.isComplete ||
      aggregate.validation.conflicts.length ||
      aggregate.validation.warnings.some((w) => w.field === 'manifest.files')
    ) {
      throw new Error('Invalid or incomplete SRS');
    }
    const normalized = normalizeSrsForVerification(aggregate.srs);
    const { items: linked, hashes } = await resolveProject(root, normalized, args);
    const items = args.ref ? linked : [...linked, ...unaddressedCriteria(normalized)];
    const matched = items.filter((item) => item.status === 'matched').length;
    const ids = new Set(items.map((i) => i.srs.uc_id));
    const files = new Map(
      Array.from(ids, (id) => [id, core.findElement(project, id)?.source_files ?? []]),
    );
    return {
      success: true,
      result: {
        items: items.map((item) => ({
          ...item,
          srs: { ...item.srs, source_files: files.get(item.srs.uc_id) },
        })),
        summary: { total: items.length, matched, unmapped: items.length - matched },
        e2e_review_hashes: Object.fromEntries([...hashes].filter(([id]) => ids.has(id))),
        review_hints: [
          'Matched indicates an ID link only. Compare each Given, When and Then with setup, ordered inputs, observations, expected values and comparison rules.',
          'Check for missing, contradictory or extra steps. Trace $result references and distinguish preconditions from assertions.',
          'Check the actual driver channel and negative controls separately. This inspection does not run a test or approve a review.',
        ],
      },
    };
  });
}
