/**
 * The integration observation of a compiler 8-vcs settlement. It reads the tip of the pinned integration ref on the registered checkout of the capsule.
 * The reader is the constrained Git observer with the process-wide Git path. It reads `scope.checkout` on the pinned ref and never the current branch.
 * A checkout that does not hold the pinned ref, and each refused or failed read, fail closed.
 * The same reader observes the tree of each claimed document head of a compiler 10 settlement.
 */

import type { CapsuleScope } from '../../contract/capsule/exarchos-capsule.js';
import { createGitObserver } from '../../utils/git-observer.js';
import type { DocumentClaim, DocumentObservation } from './document-stage.js';

/** One observation: the tip, the time of the read and each accepted head that is not an ancestor of the tip. Or a refusal with its reason. */
export type IntegrationObservation =
  | { readonly kind: 'observed'; readonly tip: string; readonly observedAt: string; readonly unmerged: readonly string[] }
  | { readonly kind: 'refused'; readonly reason: string };

/**
 * Observe the tip of `ref` on the registered checkout of `scope`, then the ancestry of each head against that tip.
 * The time of the observation is the time after the tip read. A head that is not an ancestor goes into `unmerged`.
 */
export async function observeIntegration(gitPath: string, scope: CapsuleScope, ref: string, heads: readonly string[]): Promise<IntegrationObservation> {
  let observer: Awaited<ReturnType<typeof createGitObserver>>;
  try { observer = await createGitObserver(gitPath); }
  catch (error) { return { kind: 'refused', reason: error instanceof Error ? error.message : String(error) }; }
  const input = { checkout: scope.checkout, repository: scope.repository, branch: ref };
  const selected = await observer.checkout(input);
  if (selected.kind !== 'observed') return { kind: 'refused', reason: selected.reason };
  const observedAt = new Date().toISOString();
  const tip = selected.value.head;
  const unmerged: string[] = [];
  for (const head of heads) {
    const relation = await observer.ancestry(input, head, tip);
    if (relation.kind !== 'observed') return { kind: 'refused', reason: relation.reason };
    if (!relation.value) unmerged.push(head);
  }
  return { kind: 'observed', tip, observedAt, unmerged };
}

/**
 * Read the diff from `base` to `tip` on the registered checkout of `scope` on the pinned ref. The critic segment evaluates it.
 * A refused or failed read gives `undefined`, so the invariant leaf of the segment fails closed.
 */
export async function observeIntegrationDiff(gitPath: string, scope: CapsuleScope, ref: string, base: string, tip: string): Promise<string | undefined> {
  let observer: Awaited<ReturnType<typeof createGitObserver>>;
  try { observer = await createGitObserver(gitPath); }
  catch { return undefined; }
  const read = await observer.diff({ checkout: scope.checkout, repository: scope.repository, branch: ref }, base, tip);
  return read.kind === 'observed' ? read.value : undefined;
}

/** The capsule terms that tie a document claim to the workflow: the pinned integration ref and the base commits of the tasks. */
export interface DocumentTerms {
  readonly integrationRef?: string;
  readonly integrationTip?: string;
  readonly baseCommits: readonly string[];
}

/**
 * Read the tree of each claimed document head in the storage of `scope`, and name the claimed paths that each tree lacks.
 * The tree read needs no registered branch, because a document capsule pins no integration ref. A refused read gives its reason.
 * When the capsule pins an integration ref, the head must be an ancestor of its tip. A claimed path whose blob equals the blob at a task base commit is unchanged.
 *
 * Each stage gets one observation, keyed by stage id. A second claim for one stage keeps the first observation, and the shape pass refuses it.
 */
export async function observeDocumentTrees(
  gitPath: string | undefined,
  scope: CapsuleScope | undefined,
  claims: readonly DocumentClaim[],
  terms: DocumentTerms = { baseCommits: [] },
): Promise<ReadonlyMap<string, DocumentObservation>> {
  const observed = new Map<string, DocumentObservation>();
  let observer: Awaited<ReturnType<typeof createGitObserver>> | undefined;
  let failure: string | undefined;
  if (gitPath === undefined || scope === undefined) failure = 'the capsule pins no scope or no Git executable observes it';
  else {
    try { observer = await createGitObserver(gitPath); }
    catch (error) { failure = error instanceof Error ? error.message : String(error); }
  }
  const bases = new Map<string, ReadonlyMap<string, string>>();
  let tip = terms.integrationTip;
  if (observer !== undefined && scope !== undefined) {
    for (const base of new Set(terms.baseCommits)) {
      const read = await observer.treePaths({ checkout: scope.checkout, repository: scope.repository }, base);
      if (read.kind !== 'observed') { failure = read.reason; observer = undefined; break; }
      bases.set(base, read.value);
    }
  }
  if (observer !== undefined && scope !== undefined && terms.integrationRef !== undefined && tip === undefined) {
    const selected = await observer.checkout({ checkout: scope.checkout, repository: scope.repository, branch: terms.integrationRef });
    if (selected.kind === 'observed') tip = selected.value.head;
    else { failure = selected.reason; observer = undefined; }
  }
  for (const claim of claims) {
    if (observed.has(claim.stageId)) continue;
    if (observer === undefined || scope === undefined) {
      observed.set(claim.stageId, { kind: 'refused', head: claim.head, reason: failure ?? 'no observer' });
      continue;
    }
    const read = await observer.treePaths({ checkout: scope.checkout, repository: scope.repository }, claim.head);
    if (read.kind !== 'observed') {
      observed.set(claim.stageId, { kind: 'refused', head: claim.head, reason: read.reason });
      continue;
    }
    let merged = true;
    if (tip !== undefined && terms.integrationRef !== undefined) {
      const relation = await observer.ancestry({ checkout: scope.checkout, repository: scope.repository, branch: terms.integrationRef }, claim.head, tip);
      if (relation.kind !== 'observed') {
        observed.set(claim.stageId, { kind: 'refused', head: claim.head, reason: relation.reason });
        continue;
      }
      merged = relation.value;
    }
    const present = claim.paths.filter((path) => read.value.has(path));
    observed.set(claim.stageId, { kind: 'observed', head: claim.head, missing: claim.paths.filter((path) => !read.value.has(path)),
      unchanged: present.filter((path) => [...bases.values()].some((base) => base.get(path) === read.value.get(path))),
      ...(tip === undefined || merged ? {} : { unmergedFrom: tip }) });
  }
  return observed;
}
