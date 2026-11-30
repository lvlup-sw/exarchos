/** Resolves and captures the invariant policy a fresh prepare can authorize. */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { resolveCatalogSources } from '../../architecture/catalog-sources.js';
import { isReservedUserId } from '../../architecture/catalog-merge.js';
import { EnforcementSchema } from '../../architecture/invariant-schema.js';
import { parseInvariantCatalog, type InvariantEntry } from '../../architecture/invariants-loader.js';
import { appliesToIntersects } from '../../architecture/project-catalog.js';
import { resolveEffectiveCatalog } from '../../architecture/resolve-effective-catalog.js';
import { loadSdlcCatalog } from '../../architecture/sdlc-catalog.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import {
  CapsuleInvariantPolicySchema, type CapsuleInvariantPolicy, type CapsuleInvariantRule,
} from '../../contract/capsule/invariant-policy.js';
import { canonicalJson } from '../../contract/request-context.js';
import { createGitObserver } from '../../utils/git-observer.js';
import { processObservationalGitPath } from '../../utils/git-tree.js';
import type { DesignRecordSnapshot } from '../../workflow/design-record/schema.js';
import type { CheckoutConfig } from './prepare-scope.js';

type CapturedSources = {
  entries: Map<string, InvariantEntry[]>;
  byId: Map<string, CapsuleInvariantRule['source']>;
  ruleIds: Set<string>;
};

const MAX_CATALOG_BYTES = 512 * 1024;
export async function capturePolicySources(
  checkout: string, repository: string, tip: string, config: CheckoutConfig,
): Promise<CapturedSources> {
  const byId = new Map<string, CapsuleInvariantRule['source']>();
  const entries = new Map<string, InvariantEntry[]>();
  const ruleIds = new Set(loadSdlcCatalog().map((entry) => entry.id));
  const sources = resolveCatalogSources(config.catalogConfig);
  if (sources.length === 0) return { entries, byId, ruleIds };

  const executable = processObservationalGitPath();
  if (executable === undefined) throw new Error('No Git observer can read the reviewed catalog revision.');
  const observer = await createGitObserver(executable);
  const references = sources.map(source => path.relative(checkout, path.resolve(checkout, source.path)).split(path.sep).join('/'));
  const files = await observer.treeFiles({ checkout, repository }, tip, references, MAX_CATALOG_BYTES);
  if (files.kind !== 'observed') {
    throw new Error(`Cannot read registered catalogs ${sources.map(source => JSON.stringify(source.path)).join(', ')} from the reviewed Git tree. ${files.reason}`);
  }
  for (const [index, source] of sources.entries()) {
    const reference = references[index];
    const file = reference === undefined ? undefined : files.value.get(reference);
    if (file === undefined || reference === undefined) throw new Error(`Catalog '${source.path}' must be a tracked regular file at ${tip}.`);
    const { bytes, objectId: revision } = file;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const digest = createHash('sha256').update(bytes).digest('hex');
    const catalog = parseInvariantCatalog(text, reference);
    for (const rule of catalog) {
      if (ruleIds.has(rule.id) || (source.tier === 'user' && isReservedUserId(rule.id))) {
        throw new Error(`Catalog '${reference}' defines duplicate or reserved invariant '${rule.id}'.`);
      }
      ruleIds.add(rule.id);
      byId.set(rule.id, { kind: 'catalog', reference, revision, digest });
    }
    entries.set(source.path, catalog);
  }
  return { entries, byId, ruleIds };
}

function namedEnforcement(term: { mode: 'check'; check: unknown } | { mode: 'audit'; 'audit-prompt': string }): CapsuleInvariantRule['enforcement'] {
  return term.mode === 'check'
    ? { mode: 'check', tree: canonicalJson(term.check) }
    : { mode: 'audit', rubric: term['audit-prompt'] };
}

/**
 * Selects review rules that can apply to this batch. Shipped audit prompts remain guidance.
 * Exact opposite predicates at the same scope are decidable without a general solver.
 */
export function bindInvariantPolicy(input: {
  checkout: string;
  config: CheckoutConfig;
  workflowType: string;
  phase: string | undefined;
  captured: CapturedSources;
  snapshot: DesignRecordSnapshot;
  envelope: readonly string[];
  authorityIds: readonly string[];
  includeDesignTasks: boolean;
}): CapsuleInvariantPolicy {
  const { checkout, config, workflowType, phase, captured, snapshot } = input;
  const rules: CapsuleInvariantRule[] = [];
  const ids = new Set(input.authorityIds);
  const effective = phase === undefined ? [] : resolveEffectiveCatalog({
    repoRoot: checkout, config: config.catalogConfig, workflowType, phase, capturedCatalogs: captured.entries,
  }).entries;
  for (const entry of effective) {
    if (entry.enforcement === undefined) continue;
    const registered = captured.byId.get(entry.id);
    if (registered === undefined && entry.enforcement.mode === 'audit') continue;
    const source = registered ?? {
      kind: 'shipped' as const, reference: 'exarchos:shipped-sdlc', digest: contentDigest(entry.raw),
    };
    const paths = source.kind === 'shipped' ? [] : entry.appliesTo;
    if (paths.length !== 0 && !appliesToIntersects(paths, input.envelope)) continue;
    if (ids.has(entry.id)) throw new Error(`Invariant '${entry.id}' also names a workflow authority term.`);
    ids.add(entry.id);
    const severity = entry.severity;
    const effect = config.catalogConfig?.invariants?.enforcement?.review === 'advisory'
      ? 'advisory' : severity?.['by-phase']?.[phase ?? ''] ?? severity?.['by-workflow']?.[workflowType] ?? severity?.default ?? 'advisory';
    rules.push({ id: entry.id, summary: entry.summary, source, paths: [...paths], effect,
      enforcement: namedEnforcement(entry.enforcement) });
  }
  for (const task of input.includeDesignTasks ? snapshot.tasks : []) {
    for (const rule of task.policyChecks ?? []) {
      if (phase === undefined) throw new Error(`Task policy '${rule.id}' requires a critic stage in the workflow definition.`);
      if (ids.has(rule.id) || captured.ruleIds.has(rule.id) || isReservedUserId(rule.id)) {
        throw new Error(`Task policy '${rule.id}' duplicates a rule or uses a reserved id.`);
      }
      ids.add(rule.id);
      rules.push({ id: rule.id, summary: rule.summary, source: { kind: 'design', reference: snapshot.reference, digest: snapshot.digest },
        paths: [...task.files, ...task.testFiles], taskId: task.id, effect: 'blocking', enforcement: namedEnforcement(EnforcementSchema.parse(rule.enforcement)) });
    }
  }
  rules.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const predicates = new Map<string, string>();
  for (const rule of rules) {
    if (rule.effect !== 'blocking' || rule.enforcement.mode !== 'check') continue;
    const tree: unknown = JSON.parse(rule.enforcement.tree);
    const target = [...rule.paths].sort();
    const inverse = tree !== null && typeof tree === 'object' && 'not' in tree
      ? tree.not : { not: tree };
    const conflict = predicates.get(canonicalJson([target, inverse]));
    if (conflict !== undefined) throw new Error(`Mandatory invariants '${conflict}' and '${rule.id}' contradict each other.`);
    predicates.set(canonicalJson([target, tree]), rule.id);
  }
  if (Buffer.byteLength(canonicalJson(rules), 'utf8') > 64 * 1024) throw new Error('The invariant policy exceeds 64 KiB.');
  return CapsuleInvariantPolicySchema.parse({ evaluator: 'invariant-diff-v1',
    scoped: captured.entries.size !== 0 || rules.some(rule => rule.source.kind === 'design'), rules });
}
