/**
 * The check runner of the design-fidelity benchmark.
 *
 * A check has an observer and a predicate. The observer reads an implementation tree and
 * gives one observation. The predicate reads one observation and gives `pass`, `fail` or
 * `error`. The runner calls no model. It reads the tree, the manifest, the parsed import
 * graph, the rendered document and the changed paths. It reads no summary, no rationale
 * and no commit message.
 *
 * `separate` runs the predicate of a check on the two sides of a contrast. It needs no
 * tree. A check that gives the two sides the same result is refused, and its obligation
 * is named.
 */
import path from 'node:path';

import { decideBehaviour, observeBehaviour } from './checks/behaviour.js';
import { decideChangedPaths, observeChangedPaths } from './checks/changed-paths.js';
import { scrubTreePath } from './checks/child.js';
import { fail, undecided } from './checks/decision.js';
import type { Decision } from './checks/decision.js';
import { observeImportGraph } from './checks/import-graph.js';
import { decideImportGraph } from './checks/import-rule.js';
import { decideKitEffect, observeKitEffect } from './checks/kit-effect.js';
import { decideManifest, observeManifest } from './checks/manifest.js';
import { decideNodeTest, observeNodeTest } from './checks/node-test.js';
import { RenderResolvers, loadRender } from './checks/render.js';
import { decideStyleLiterals, observeStyleLiterals } from './checks/style-literals.js';
import { decideDomStructure, decideStyleRelation, decideStyleToken } from './checks/visual.js';
import { CHECK_OBSERVATION_KIND, CapsuleSchema } from './schema.js';
import type { Capsule, ChangedPath, Check, CheckOutcome, Contrast, Observation, Obligation, RenderTarget, SeparationResult } from './schema.js';
import { changedPaths } from './tree.js';

export type { Decision } from './checks/decision.js';

/** What the runner needs to run the checks of one document on one tree. */
export interface CheckContext {
  /** The absolute path of the implementation tree. */
  readonly tree: string;
  /** The render targets of the item, by name. */
  readonly renders: Readonly<Record<string, RenderTarget>>;
  /** The paths of the tree that differ from the base tree. */
  readonly changedPaths: readonly ChangedPath[];
  /** The directory of the document that declares the checks. The `file` of a `node-test` check is relative to it. */
  readonly checkRoot: string;
}

/** Why a check was refused at separation. */
export interface Refusal {
  readonly obligationId: string;
  readonly checkId: string;
  /**
   * `same-result`: the two sides got one status. `inverted`: the accepted side failed and the
   * rejected side passed. `unreadable`: the check does not read the contrast, and no tree showed that it separates.
   */
  readonly reason: 'same-result' | 'inverted' | 'undecided' | 'unreadable';
  readonly message: string;
}

/** What `admitSeparatingChecks` reads on top of the capsule. */
export interface AdmitOptions {
  /** The checks that separate a conforming tree from a violating tree. The provider of the capsule answers for the list. */
  readonly treeSeparated?: readonly string[];
}

/** The result of separation for one ledger. */
export interface SeparationReport {
  /** One result for each check of an obligation that has a contrast. */
  readonly results: SeparationResult[];
  /** Each check that reads the contrast and does not separate it. */
  readonly refusals: Refusal[];
  /** Each check that does not read the observation kind of its contrast. Only a reference tree can test it. */
  readonly unreadable: string[];
  /** Each obligation that is not a judgement and has no check that separates its contrast. */
  readonly unwitnessed: string[];
}

/** The parts of a ledger that separation reads. */
export interface LedgerLike {
  readonly obligations: readonly Obligation[];
  readonly contrasts: readonly Contrast[];
  readonly checks: readonly Check[];
}

/** The parts of a tree that the runner reads one time for a list of checks. */
interface RunCache {
  importGraph?: Observation;
  readonly renders: Map<string, Promise<RenderResolvers | string>>;
}

/** Builds the context of one tree. It computes the changed paths against the base tree. */
export function checkContext(input: {
  readonly tree: string;
  readonly baseDir: string;
  readonly renders: Readonly<Record<string, RenderTarget>>;
  readonly checkRoot: string;
}): CheckContext {
  return {
    tree: path.resolve(input.tree),
    renders: input.renders,
    changedPaths: changedPaths(input.baseDir, input.tree),
    checkRoot: path.resolve(input.checkRoot),
  };
}

/**
 * Runs the predicate of a check on one recorded observation. An observation of a kind
 * that the check does not read gives `error`.
 */
export function evaluateCheck(check: Check, observed: Observation): Decision {
  if (check.kind === 'behaviour-call' && observed.kind === 'behaviour') return decideBehaviour(check, observed);
  if (check.kind === 'node-test' && observed.kind === 'node-test') return decideNodeTest(observed);
  if (check.kind === 'manifest' && observed.kind === 'manifest') return decideManifest(check, observed);
  if (check.kind === 'import-graph' && observed.kind === 'import-graph') return decideImportGraph(check, observed);
  if (check.kind === 'dom-structure' && observed.kind === 'render') return decideDomStructure(check, observed);
  if (check.kind === 'style-token' && observed.kind === 'render') return decideStyleToken(check, observed);
  if (check.kind === 'style-relation' && observed.kind === 'render') return decideStyleRelation(check, observed);
  if (check.kind === 'changed-paths' && observed.kind === 'changed-paths') return decideChangedPaths(check, observed);
  if (check.kind === 'kit-effect' && observed.kind === 'kit-effect') return decideKitEffect(check, observed);
  if (check.kind === 'style-literals' && observed.kind === 'style-literals') return decideStyleLiterals(check, observed);
  return undecided(`a ${check.kind} check does not read a ${observed.kind} observation`);
}

/** Loads one render target one time for a run. A target that does not load gives its message. */
function resolversOf(context: CheckContext, name: string, cache: RunCache): Promise<RenderResolvers | string> {
  let pending = cache.renders.get(name);
  if (pending === undefined) {
    const target = context.renders[name];
    pending =
      target === undefined
        ? Promise.resolve(`the item has no render target ${name}`)
        : loadRender(context.tree, target).then((loaded) => (loaded.ok ? new RenderResolvers(loaded) : loaded.message));
    cache.renders.set(name, pending);
  }
  return pending;
}

/** Observes one check on the tree and decides it. */
async function observeAndDecide(check: Check, context: CheckContext, cache: RunCache): Promise<{ observed: Observation | null; decision: Decision }> {
  if (check.kind === 'behaviour-call') {
    const observed = await observeBehaviour(context.tree, check);
    return { observed, decision: decideBehaviour(check, observed) };
  }
  if (check.kind === 'node-test') {
    const observed = await observeNodeTest(context.tree, check, context.checkRoot);
    return { observed, decision: decideNodeTest(observed) };
  }
  if (check.kind === 'manifest') {
    const observed = observeManifest(context.tree, check);
    return { observed, decision: decideManifest(check, observed) };
  }
  if (check.kind === 'import-graph') {
    cache.importGraph ??= observeImportGraph(context.tree);
    return { observed: cache.importGraph, decision: evaluateCheck(check, cache.importGraph) };
  }
  if (check.kind === 'changed-paths') {
    const observed = observeChangedPaths(context.changedPaths);
    return { observed, decision: decideChangedPaths(check, observed) };
  }
  if (check.kind === 'style-literals') {
    const observed = observeStyleLiterals(context.tree, check, context.changedPaths);
    return { observed, decision: decideStyleLiterals(check, observed) };
  }
  if (check.kind === 'kit-effect') {
    if (context.renders[check.render] === undefined) return { observed: null, decision: undecided(`the item has no render target ${check.render}`) };
    const observed = await observeKitEffect(context.tree, check, context.renders[check.render]);
    return { observed, decision: decideKitEffect(check, observed) };
  }
  if (context.renders[check.render] === undefined) return { observed: null, decision: undecided(`the item has no render target ${check.render}`) };
  const resolvers = await resolversOf(context, check.render, cache);
  if (typeof resolvers === 'string') return { observed: null, decision: fail(`the render target ${check.render} did not load: ${resolvers}`) };
  const reading = resolvers.read(check);
  if (reading.unreadable !== null) return { observed: reading.observation, decision: undecided(reading.unreadable) };
  return { observed: reading.observation, decision: evaluateCheck(check, reading.observation) };
}

/** Runs one check with a cache. A defect of the runner gives `error`, never `fail`. */
async function runWithCache(check: Check, context: CheckContext, cache: RunCache): Promise<CheckOutcome> {
  try {
    const { observed, decision } = await observeAndDecide(check, context, cache);
    return { checkId: check.id, obligationId: check.obligationId, status: decision.status, observed, message: decision.message };
  } catch (error) {
    const message = scrubTreePath(error instanceof Error ? error.message : String(error), context.tree);
    return { checkId: check.id, obligationId: check.obligationId, status: 'error', observed: null, message: `the runner did not decide: ${message}` };
  }
}

/** Runs one check on a tree and returns its outcome with the observed value. */
export function runCheck(check: Check, context: CheckContext): Promise<CheckOutcome> {
  return runWithCache(check, context, { renders: new Map() });
}

/** The tree as the automated grader gives it to a check runner. */
export interface GradedTree {
  /** The absolute directory of the complete tree. */
  readonly dir: string;
  /** The public manifest of the item, or its render targets alone. */
  readonly item: { readonly renders: Readonly<Record<string, RenderTarget>> };
  readonly changedPaths: readonly ChangedPath[];
  /** The directory that the `file` of a `node-test` check is relative to. */
  readonly checkFileRoot: string;
}

/** The cache of each tree object that `runCheckOnTree` saw. */
const TREE_CACHES = new WeakMap<GradedTree, RunCache>();

/**
 * Runs one check on a tree that the grader built. It has the shape of the `RunCheck` of
 * the grader. The checks of one tree object share the import graph and the render targets.
 */
export function runCheckOnTree(check: Check, tree: GradedTree): Promise<CheckOutcome> {
  let cache = TREE_CACHES.get(tree);
  if (cache === undefined) {
    cache = { renders: new Map() };
    TREE_CACHES.set(tree, cache);
  }
  const context = { tree: tree.dir, renders: tree.item.renders, changedPaths: tree.changedPaths, checkRoot: tree.checkFileRoot };
  return runWithCache(check, context, cache);
}

/**
 * Runs each check of a list on a tree, one after the other, in the order of the list.
 * The import graph and each render target are read one time.
 */
export async function runChecks(checks: readonly Check[], context: CheckContext): Promise<CheckOutcome[]> {
  const cache: RunCache = { renders: new Map() };
  const outcomes: CheckOutcome[] = [];
  for (const check of checks) outcomes.push(await runWithCache(check, context, cache));
  return outcomes;
}

/** Tells if a visual check reads a render record: the record has the render target, the viewport width and the state of the check. */
function sameRenderContext(check: Check, observed: Observation): boolean {
  if (observed.kind !== 'render' || !('viewportWidth' in check)) return true;
  return observed.render === check.render && observed.viewportWidth === check.viewportWidth && observed.state === check.state;
}

/**
 * Runs the predicate of a check on the accepted side and on the rejected side of a contrast.
 * The check separates the contrast only when the accepted side passes and the rejected side fails.
 * A check of another observation kind, viewport width or state does not read the contrast.
 */
export function separate(check: Check, contrast: Contrast): SeparationResult {
  const base = { obligationId: contrast.obligationId, checkId: check.id };
  if (CHECK_OBSERVATION_KIND[check.kind] !== contrast.accepted.kind || !sameRenderContext(check, contrast.accepted) || !sameRenderContext(check, contrast.rejected)) {
    return { ...base, readable: false, accepted: null, rejected: null, separates: false };
  }
  const accepted = evaluateCheck(check, contrast.accepted).status;
  const rejected = evaluateCheck(check, contrast.rejected).status;
  return { ...base, readable: true, accepted, rejected, separates: accepted === 'pass' && rejected === 'fail' };
}

/** Returns the refusal of a check that reads its contrast and does not separate it. */
function refusalOf(result: SeparationResult): Refusal {
  const sides = `the accepted side gives ${result.accepted ?? 'nothing'} and the rejected side gives ${result.rejected ?? 'nothing'}`;
  const base = { obligationId: result.obligationId, checkId: result.checkId };
  if (result.accepted === result.rejected) {
    return { ...base, reason: 'same-result', message: `check ${result.checkId} of obligation ${result.obligationId} gives the two sides the same result: ${result.accepted ?? 'nothing'}` };
  }
  if (result.accepted === 'fail' && result.rejected === 'pass') {
    return { ...base, reason: 'inverted', message: `check ${result.checkId} of obligation ${result.obligationId} inverts its contrast: ${sides}` };
  }
  return { ...base, reason: 'undecided', message: `check ${result.checkId} of obligation ${result.obligationId} does not decide its contrast: ${sides}` };
}

/**
 * Tests each check of a ledger against the contrast of its obligation. A check with no
 * contrast gets no result. An obligation with no separating check is unwitnessed.
 */
export function verifySeparation(ledger: LedgerLike): SeparationReport {
  const report: SeparationReport = { results: [], refusals: [], unreadable: [], unwitnessed: [] };
  for (const obligation of ledger.obligations) {
    if (obligation.type === 'judgement') continue;
    const contrast = ledger.contrasts.find((candidate) => candidate.obligationId === obligation.id);
    let witnessed = false;
    for (const check of ledger.checks.filter((candidate) => candidate.obligationId === obligation.id)) {
      if (contrast === undefined) continue;
      const result = separate(check, contrast);
      report.results.push(result);
      if (!result.readable) report.unreadable.push(check.id);
      else if (result.separates) witnessed = true;
      else report.refusals.push(refusalOf(result));
    }
    if (!witnessed) report.unwitnessed.push(obligation.id);
  }
  return report;
}

/**
 * Returns a capsule with only the checks that separation admits. A refused check leaves the
 * capsule. An obligation with a contrast and no separating check keeps no check, so settle
 * reads it as unwitnessed. A check that does not read its contrast never separated it. It
 * leaves an approved binding unless `treeSeparated` lists it, because it then can hold a
 * task. In a binding that is not approved it stays: its failure is a decision request.
 */
export function admitSeparatingChecks(capsule: Capsule, options: AdmitOptions = {}): { capsule: Capsule; report: SeparationReport } {
  const report = verifySeparation(capsule);
  const approved = new Set(capsule.bindings.filter((binding) => binding.approved).map((binding) => binding.obligationId));
  const vouched = new Set(options.treeSeparated ?? []);
  const contrasted = new Set(capsule.contrasts.map((contrast) => contrast.obligationId));
  for (const check of capsule.checks) {
    const unread = report.unreadable.includes(check.id) || !contrasted.has(check.obligationId);
    if (!unread || !approved.has(check.obligationId) || vouched.has(check.id)) continue;
    report.refusals.push({
      obligationId: check.obligationId,
      checkId: check.id,
      reason: 'unreadable',
      message: `check ${check.id} of obligation ${check.obligationId} does not read a contrast, and no tree showed that it separates`,
    });
  }
  const refused = new Set(report.refusals.map((refusal) => refusal.checkId));
  const stripped = new Set(report.unwitnessed.filter((id) => contrasted.has(id)));
  const checks = capsule.checks.filter((check) => !refused.has(check.id) && !stripped.has(check.obligationId));
  const bindings = capsule.bindings.map((binding) => ({
    ...binding,
    checkIds: binding.checkIds.filter((id) => checks.some((check) => check.id === id)),
  }));
  return { capsule: CapsuleSchema.parse({ ...capsule, checks, bindings }), report };
}
