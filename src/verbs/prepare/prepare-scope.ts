/**
 * The scope of one `prepare` call: the repository of `repoRoot`, the commit of the base, and the config digest of the checkout.
 *
 * The caller names the repository with an absolute `repoRoot`, so prepare reads nothing from the server directory.
 * Git gives the root of the work tree as the checkout, and the common dir as the repository.
 * For a user workflow type, the locate step observes the repository before the base resolves, because the definition loads from the checkout.
 * Then the scope takes that observation, so git observes the repository once.
 * The base commit must hold the landed commit of each completed blocker of the batch.
 * A capsule that custody cannot return is not compared with the repository of the call.
 *
 * The config and the catalogs load from the checkout. A config that does not load, an unresolved registered catalog
 * and a static analysis that is not blocking each refuse. The text of the design reference decides if prepare reads the record.
 *
 * Each refusal here occurs before any effect. The module imports nothing from `src/verbs/settle`, so settle can import the config digest
 * and the config of the checkout. It imports no registry module, because the registration of prepare imports this module.
 */

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { InvariantEntry } from '../../architecture/invariants-loader.js';
import { resolveEffectiveCatalog } from '../../architecture/resolve-effective-catalog.js';
import { loadRemitConfigOutcome, type RemitConfigOutcome } from '../../config/load-remit-config.js';
import { resolveConfig, type ResolvedProjectConfig } from '../../config/resolve.js';
import type { FullRemitConfig } from '../../config/yaml-schema.js';
import { compilerNamespace } from '../../contract/capsule/compiler-policy.js';
import { projectConfigNames } from '../../config/project-names.js';
import { loadProjectConfig, parseProjectConfig } from '../../config/yaml-loader.js';
import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import type { CapsuleScope, RemitCapsuleV1 } from '../../contract/capsule/remit-capsule.js';
import type { RunBundleStore } from '../../events/bundle/run-bundle-store.js';
import { readDesignRecord, readDesignRecordAt } from '../../workflow/design-record/read.js';
import type { DesignRecordReadResult } from '../../workflow/design-record/schema.js';
import {
  isAncestor,
  normalizedPath,
  observeRepository,
  resolveCommit,
  type AncestryRead,
  type CommitRead,
  type RepositoryObservation,
} from '../../utils/git-tree.js';
import type { CatalogInvariant } from './bind-authority.js';
import type { CheckoutLocation, LocatedCheckout } from './definition-registry.js';
import { capsuleOfRecord, latestPreparedRecordOf } from './prepared-record.js';
import type { PrepareRefusal } from './types.js';

/**
 * The rule of an absolute `repoRoot`: a slash, or a drive letter and a separator.
 * The action schema of prepare and the handler apply the same rule, because a direct handler call skips the schema.
 */
export const ABSOLUTE_REPO_ROOT = /^(?:\/|[A-Za-z]:[\\/])/;

/**
 * The prefix of the full name of a tag. prepare reads the tag of the name of the base with it.
 * Git prefers a tag to a branch of the same name, so such a tag makes the name of the base point to the tag.
 */
const TAG_REF_PREFIX = 'refs/tags/';

/** The error codes of a read that mean that the file is absent. */
const ABSENT_FILE_CODES: ReadonlySet<string> = new Set(['ENOENT', 'ENOTDIR']);

/**
 * The three git reads of prepare: the repository of a directory, the commit of a ref, and the ancestry of two commits.
 * Production uses {@link GIT_SCOPE}. A test passes its own reads, as it passes its own catalog.
 */
export interface ScopeGit {
  readonly observe: (dir: string) => Promise<RepositoryObservation>;
  readonly commitOf: (checkout: string, ref: string) => Promise<CommitRead>;
  readonly isAncestor: (checkout: string, ancestor: string, descendant: string) => Promise<AncestryRead>;
}

/** The git reads of production, each from the shared git observation. */
export const GIT_SCOPE: ScopeGit = { observe: observeRepository, commitOf: resolveCommit, isAncestor };

/** The rows of one stream read, as the handler reads them. */
type StreamRows = readonly { readonly type: string; readonly sequence: number; readonly data?: unknown }[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads the absolute `repoRoot` of a call, or the message of an `INVALID_INPUT` refusal.
 * A relative path is refused, because git resolves it against the server directory.
 */
export function readRepoRoot(
  raw: Record<string, unknown>,
): { readonly ok: true; readonly repoRoot: string } | { readonly ok: false; readonly message: string } {
  const repoRoot = raw.repoRoot;
  if (typeof repoRoot !== 'string' || repoRoot.length === 0) {
    return {
      ok: false,
      message:
        'repoRoot is required: the absolute path of the worktree where the integration branch is checked out. ' +
        'prepare pins the repository of that path and reads no server directory.',
    };
  }
  if (!ABSOLUTE_REPO_ROOT.test(repoRoot)) {
    return {
      ok: false,
      message:
        `repoRoot ${JSON.stringify(repoRoot)} is not an absolute path. Git resolves a relative path against the ` +
        'server directory, so pass the absolute path of the worktree where the integration branch is checked out.',
    };
  }
  return { ok: true, repoRoot };
}

/** The error code of a failed file read, or the message when the error has no code. */
function errorCodeOf(error: unknown): string {
  if (isRecord(error) && typeof error.code === 'string') return error.code;
  return error instanceof Error ? error.message : String(error);
}

type ConfigEntry = {
  readonly term: { readonly name: string; readonly digest: string | null; readonly unreadable?: string };
  readonly bytes?: Buffer;
};

/** An unreadable file records the read error in its digest term. An absent file only records its name. */
async function configEntryOf(checkout: string, name: string): Promise<ConfigEntry> {
  try {
    const bytes = await readFile(path.join(checkout, name));
    return { term: { name, digest: createHash('sha256').update(bytes).digest('hex') }, bytes };
  } catch (error) {
    const code = errorCodeOf(error);
    const term = ABSENT_FILE_CODES.has(code) ? { name, digest: null } : { name, digest: null, unreadable: code };
    return { term };
  }
}

type CheckoutConfigSnapshot = {
  readonly digest: string;
  readonly resolveProjectConfig: () => ResolvedProjectConfig;
};

/**
 * Captures both config files in precedence order. A caller can compare the digest before parsing the
 * captured bytes. The parser never reads the checkout again.
 */
export async function checkoutConfigSnapshot(checkout: string, compilerVersion?: string): Promise<CheckoutConfigSnapshot> {
  const entries: ConfigEntry[] = [];
  const namespace = compilerNamespace(compilerVersion);
  const names = namespace === 'remit' ? projectConfigNames(checkout) : [`.${namespace}.yml`, `.${namespace}.yaml`];
  for (const name of names) entries.push(await configEntryOf(checkout, name));
  const selected = entries.find(({ bytes, term }) => bytes !== undefined || term.unreadable !== undefined);
  return {
    digest: contentDigest(entries.map(({ term }) => term)),
    resolveProjectConfig: () => resolveConfig(selected?.bytes === undefined
      ? {}
      : parseProjectConfig(selected.bytes.toString('utf8'), path.join(checkout, selected.term.name))),
  };
}

/** The digest covers both config filenames, including files that are absent or unreadable. */
export async function configDigestAt(checkout: string): Promise<string> {
  return (await checkoutConfigSnapshot(checkout)).digest;
}

/**
 * The resolved config of a checkout, from the reader that the gates use.
 * prepare compiles the policy of a batch from it, and settle runs the segments of the batch under it.
 */
export function checkoutProjectConfig(checkout: string): ResolvedProjectConfig {
  return resolveConfig(loadProjectConfig(checkout));
}

/** The config of a checkout, as prepare compiles from it. */
export interface CheckoutConfig {
  /** The path of the `.remit.yml` that loaded, or `undefined` when the checkout holds none. */
  readonly source: string | undefined;
  /** The config that registers the catalogs. It is `undefined` when the checkout holds no `.remit.yml`. */
  readonly catalogConfig: FullRemitConfig | undefined;
  /** The resolved policy and severities, from the reader that settle and the gates use. */
  readonly projectConfig: ResolvedProjectConfig;
  /** The one read of the file. The resolver of the verification profile takes it, so the resolver reads the file no more and spawns no git. */
  readonly outcome: RemitConfigOutcome;
}

/**
 * Loads the config of a checkout, or the refusal for a config that does not load.
 * The checkout is the root of its work tree, so the search reads no other directory and spawns no git.
 * A file that does not parse, fails the schema or cannot be read refuses `SCOPE_UNRESOLVED`, and the message names the file.
 */
export function loadCheckoutConfig(
  checkout: string,
): { readonly ok: true; readonly config: CheckoutConfig } | { readonly ok: false; readonly refusal: PrepareRefusal } {
  const outcome = loadRemitConfigOutcome(checkout, { findRepoRoot: () => checkout });
  if (outcome.kind === 'invalid') {
    return {
      ok: false,
      refusal: {
        code: 'SCOPE_UNRESOLVED',
        message:
          `the config '${outcome.source}' of the checkout '${checkout}' does not load (${outcome.message}). prepare ` +
          'compiles the gates and the catalogs of the batch from that file, so nothing was compiled or recorded. ' +
          `Repair or remove '${outcome.source}', then prepare again.`,
      },
    };
  }
  const loaded = outcome.kind === 'loaded' ? outcome.result : undefined;
  return {
    ok: true,
    config: {
      source: loaded?.source,
      catalogConfig: loaded?.config,
      projectConfig: checkoutProjectConfig(checkout),
      outcome,
    },
  };
}

/** The input of {@link resolveCheckoutCatalog}. */
export interface CheckoutCatalogInput {
  readonly checkout: string;
  readonly config: CheckoutConfig;
  readonly phase: string;
  readonly workflowType: string;
  readonly capturedCatalogs?: ReadonlyMap<string, InvariantEntry[]>;
}

/**
 * The invariants of the effective catalog of a checkout, by id and summary, or the refusal for a registered catalog that does not resolve.
 * A relative catalog path resolves against the checkout. The refusal reads the unresolved sources of the resolver, not the text of a warning.
 * It names the first unresolved catalog, the path that the resolver tried, and the config that registers it.
 */
export function resolveCheckoutCatalog(
  input: CheckoutCatalogInput,
):
  | { readonly ok: true; readonly invariants: readonly CatalogInvariant[] }
  | { readonly ok: false; readonly refusal: PrepareRefusal } {
  const { checkout, config } = input;
  const resolved = resolveEffectiveCatalog({
    repoRoot: checkout,
    config: config.catalogConfig,
    phase: input.phase,
    workflowType: input.workflowType,
    capturedCatalogs: input.capturedCatalogs,
  });
  const [unresolved] = resolved.unresolvedSources;
  if (unresolved !== undefined) {
    const fault =
      unresolved.cause === 'not-found' ? `no file is at '${unresolved.resolved}'` : `the file '${unresolved.resolved}' does not load`;
    return {
      ok: false,
      refusal: {
        code: 'SCOPE_UNRESOLVED',
        message:
          `the config '${config.source ?? checkout}' registers the ${unresolved.tier} invariant catalog '${unresolved.path}', ` +
          `and ${fault} (${unresolved.warning}). The capsule binds the invariants of each registered catalog, so nothing was ` +
          `compiled or recorded. Put a valid catalog at '${unresolved.resolved}', or remove its registration, then prepare again.`,
      },
    };
  }
  return { ok: true, invariants: resolved.entries.map((entry) => ({
    id: entry.id, summary: entry.summary, appliesTo: entry.appliesTo, ...(entry.enforcement?.mode === 'audit' ? { audit: true } : {}),
  })) };
}

/**
 * The refusal for a static analysis that the checkout config does not make blocking, or `undefined`.
 * A task completes only on a passing static-analysis record. Under a disabled or warning-only gate, no task of the batch can complete.
 */
export function staticAnalysisRefusal(
  checkout: string,
  severity: 'blocking' | 'warning' | 'disabled',
): PrepareRefusal | undefined {
  if (severity === 'blocking') return undefined;
  return {
    code: 'SCOPE_UNRESOLVED',
    message:
      `the config of the checkout '${checkout}' makes check_static_analysis ${severity === 'disabled' ? 'disabled' : 'warning-only'}. ` +
      'A task completes only on a passing static-analysis record, so no task of the batch can complete, and nothing ' +
      'was compiled or recorded. Make check_static_analysis blocking in review.gates or review.dimensions.D2 of the ' +
      '.remit.yml of the checkout, then prepare again.',
  };
}

/**
 * Classify and hash the same legacy design bytes. Resolve the reference within the checkout before following any symlink.
 */
export async function legacyDesignAt(
  checkout: string,
  designRef: string | undefined,
): Promise<{ readonly digest: string; readonly read: DesignRecordReadResult } | undefined> {
  if (designRef === undefined) return undefined;
  const record = normalizedPath(ABSOLUTE_REPO_ROOT.test(designRef) ? designRef : `${checkout}/${designRef}`);
  const relative = path.posix.relative(checkout, record);
  if (relative === '' || relative === '..' || relative.startsWith('../') || path.posix.isAbsolute(relative)) return undefined;
  let bytes: Buffer;
  try {
    bytes = await readFile(record);
  } catch {
    return undefined;
  }
  return { digest: createHash('sha256').update(bytes).digest('hex'), read: readDesignRecord(bytes, designRef) };
}

/** Apply the typed reference rule before the shared checkout reader follows a symlink. */
export function readTypedDesignAt(checkout: string, reference: string): Promise<DesignRecordReadResult> {
  if (path.posix.isAbsolute(reference) || path.win32.isAbsolute(reference)) {
    return Promise.resolve({ kind: 'invalid', reference, message: 'Use a relative design reference.' });
  }
  return readDesignRecordAt(checkout, reference);
}

/**
 * The landed commit of one task on a base, from raw row data, because a parse of the completion row drops `commit`.
 * It is the `mergeSha` of the latest `merge.executed` row of the task whose `targetBranch` is the base.
 * Else it is the `commit` of the latest completion row of the task. A task with neither has no known commit.
 */
function landedCommitOf(rows: StreamRows, taskId: string, baseRef: string): string | undefined {
  let merged: string | undefined;
  let completed: string | undefined;
  for (const row of rows) {
    const data = row.data;
    if (!isRecord(data) || data.taskId !== taskId) continue;
    if (row.type === 'merge.executed' && data.targetBranch === baseRef && typeof data.mergeSha === 'string' && data.mergeSha.length > 0) {
      merged = data.mergeSha;
    } else if (row.type === 'task.completed' && typeof data.commit === 'string' && data.commit.length > 0) {
      completed = data.commit;
    }
  }
  return merged ?? completed;
}

/** What git observed for a call: the checkout and the repository of `repoRoot`, and the commit of the base in that checkout. */
export interface ObservedScope {
  readonly checkout: string;
  readonly repository: string;
  readonly baseCommit: string;
}

/** The input of {@link observeScope}. */
export interface ScopeInput {
  readonly streamId: string;
  readonly repoRoot: string;
  readonly baseRef: string;
  /** The completed blockers of each batch task, keyed by task id, as the partition gives them. */
  readonly completedBlockers: Readonly<Record<string, readonly string[]>>;
  /** The stream read of the call. The landed commits come from its rows. */
  readonly rows: StreamRows;
  readonly git: ScopeGit;
  /** The observation of the locate step. When it is present, git does not observe the repository again. */
  readonly located?: LocatedCheckout;
}

type ScopeOutcome =
  | { readonly ok: true; readonly observed: ObservedScope }
  | { readonly ok: false; readonly refusal: PrepareRefusal };

function scopeUnresolved(message: string): ScopeOutcome {
  return { ok: false, refusal: { code: 'SCOPE_UNRESOLVED', message } };
}

function baseUnresolved(message: string): ScopeOutcome {
  return { ok: false, refusal: { code: 'BASE_UNRESOLVED', message } };
}

/** The refusal for a read of the base that git did not answer. The read of the same-name tag and the read of the base both give it. */
function baseUnobservable(streamId: string, baseRef: string, checkout: string, cause: string): ScopeOutcome {
  return baseUnresolved(
    `git could not resolve the integration branch '${baseRef}' of '${streamId}' in '${checkout}' (${cause}), ` +
      'so nothing was compiled or recorded. Check that git runs in that directory, then prepare again.',
  );
}

/** The tasks of the batch that wait on each completed blocker, keyed by the blocker, in sorted order. */
function waitersOf(completedBlockers: Readonly<Record<string, readonly string[]>>): Map<string, string[]> {
  const waiters = new Map<string, string[]>();
  for (const [taskId, blockers] of Object.entries(completedBlockers)) {
    for (const blocker of blockers) waiters.set(blocker, [...(waiters.get(blocker) ?? []), taskId]);
  }
  return new Map([...waiters.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** The refusal for a completed blocker whose landed commit the base does not hold. It names the blocker and both recoveries. */
function blockerNotOnBase(
  blocker: string,
  waiting: readonly string[],
  landed: string,
  baseRef: string,
  baseCommit: string,
  cause: string | undefined,
): ScopeOutcome {
  const tasks = waiting.map((taskId) => `'${taskId}'`).join(', ');
  return baseUnresolved(
    `task '${blocker}' is complete, and its landed commit ${landed} is not on '${baseRef}' at ${baseCommit}` +
      `${cause === undefined ? '' : ` (${cause})`}. ${tasks} wait on it and would fork from a base without its work, ` +
      `so nothing was compiled or recorded. Land '${blocker}' on '${baseRef}', then prepare again. If '${blocker}' ` +
      'landed by a squash or a rebase, record that landing with a merge.executed row whose ' +
      `taskId is '${blocker}', whose targetBranch is '${baseRef}' and whose mergeSha is the landed commit, then prepare again.`,
  );
}

/**
 * Observes the scope of a call before any effect, in three steps.
 * First git finds the repository of `repoRoot`, or the scope takes the observation of the locate step.
 * A directory outside a git work tree refuses `SCOPE_UNRESOLVED`.
 * Then the base resolves to a commit in the checkout. A tag with the name of the base refuses `BASE_UNRESOLVED` before that read.
 * A base with no commit refuses `BASE_UNRESOLVED` too.
 *
 * Last, the base commit must hold the landed commit of each completed blocker. A blocker with no known commit is not checked.
 */
export async function observeScope(input: ScopeInput): Promise<ScopeOutcome> {
  const { streamId, repoRoot, baseRef, git } = input;
  const located = input.located ?? (await git.observe(repoRoot));
  if (located.kind === 'no-work-tree') {
    return scopeUnresolved(
      `repoRoot '${repoRoot}' is not inside a git work tree, so prepare cannot pin the repository of the batch, and ` +
        `nothing was compiled or recorded. Pass as repoRoot the worktree where '${baseRef}' is checked out, then prepare again.`,
    );
  }
  if (located.kind === 'unobservable') {
    return scopeUnresolved(
      `git could not observe repoRoot '${repoRoot}' (${located.cause}), so prepare cannot pin the repository of the ` +
        'batch, and nothing was compiled or recorded. Check that git runs in that directory, then prepare again.',
    );
  }
  const { toplevel: checkout, repository } = located;

  const tag = await git.commitOf(checkout, `${TAG_REF_PREFIX}${baseRef}`);
  if (tag.kind === 'commit') {
    return baseUnresolved(
      `'${streamId}' records the integration branch '${baseRef}', and the repository of '${checkout}' also holds the ` +
        `tag '${TAG_REF_PREFIX}${baseRef}' at ${tag.commit}. Git resolves the name '${baseRef}' to the tag, so the base ` +
        'commit and the base of the diff gates are not the tip of the branch, and nothing was compiled or recorded. ' +
        'Delete or rename the tag, then prepare again.',
    );
  }
  if (tag.kind === 'unobservable') return baseUnobservable(streamId, baseRef, checkout, tag.cause);

  const base = await git.commitOf(checkout, baseRef);
  if (base.kind === 'absent') {
    return baseUnresolved(
      `'${streamId}' records the integration branch '${baseRef}', and the repository of '${checkout}' holds no commit ` +
        'of it, so no task in the batch has a commit to fork from, and nothing was compiled or recorded. Create ' +
        `'${baseRef}' in that repository, or pass as repoRoot a worktree of the repository that holds it, then prepare again.`,
    );
  }
  if (base.kind === 'unobservable') return baseUnobservable(streamId, baseRef, checkout, base.cause);
  const baseCommit = base.commit;

  for (const [blocker, waiting] of waitersOf(input.completedBlockers)) {
    const landed = landedCommitOf(input.rows, blocker, baseRef);
    if (landed === undefined) continue;
    const ancestry = await git.isAncestor(checkout, landed, baseCommit);
    if (ancestry.kind === 'ancestor') continue;
    const cause = ancestry.kind === 'unobservable' ? ancestry.cause : undefined;
    return blockerNotOnBase(blocker, waiting, landed, baseRef, baseCommit, cause);
  }
  return { ok: true, observed: { checkout, repository, baseCommit } };
}

/** A `SCOPE_UNRESOLVED` refusal of the locate step. The message names its finding after its first sentence. */
function locateUnresolved(finding: string, cause: string, recovery: string): CheckoutLocation {
  return {
    ok: false,
    refusal: {
      code: 'SCOPE_UNRESOLVED',
      message:
        `${cause}, so prepare cannot read the workflow definitions of the checkout, and nothing was compiled or recorded ` +
        `(finding: ${finding}). ${recovery}`,
    },
  };
}

/**
 * The locate step of a user workflow type. Git finds the root of the work tree of `repoRoot` before the base resolves,
 * because the definition of the type loads from that checkout. So each text names `repoRoot` and holds no base.
 * A directory outside a git work tree and a directory that git cannot observe each refuse `SCOPE_UNRESOLVED`.
 */
export async function locateCheckout(repoRoot: string, git: ScopeGit): Promise<CheckoutLocation> {
  const located = await git.observe(repoRoot);
  if (located.kind === 'no-work-tree') {
    return locateUnresolved(
      'no-work-tree',
      `repoRoot '${repoRoot}' is not inside a git work tree`,
      'Pass as repoRoot a worktree of the repository whose .remit/workflows/ declares the workflow type, then prepare again.',
    );
  }
  if (located.kind === 'unobservable') {
    return locateUnresolved(
      'unobservable',
      `git could not observe repoRoot '${repoRoot}' (${located.cause})`,
      'Check that git runs in that directory, then prepare again.',
    );
  }
  return { ok: true, located };
}

/** The input of {@link otherRepositoryRefusal}. */
export interface RepositoryCheckInput {
  readonly streamId: string;
  readonly repoRoot: string;
  /** The repository that git observed for `repoRoot`. */
  readonly repository: string;
  /** The stream read of the call. The latest prepared record comes from its rows. */
  readonly rows: StreamRows;
  /** The store of the revision reads, so a seam that counts reads sees this read too. */
  readonly bundles: RunBundleStore;
  readonly pinnedCapsule?: RemitCapsuleV1;
}

/**
 * The refusal for a call in another repository than the latest capsule of the workflow, or `undefined`.
 * The handler calls it only on a call that compiles, so a replay reads no bundle.
 * A workflow with no prepared record, a capsule with no scope, and a capsule that custody cannot return are not compared.
 */
export async function otherRepositoryRefusal(input: RepositoryCheckInput): Promise<PrepareRefusal | undefined> {
  const latest = latestPreparedRecordOf(input.rows);
  if (latest === undefined) return undefined;
  let pinned: CapsuleScope | undefined;
  try {
    const capsule = input.pinnedCapsule ?? (await capsuleOfRecord(latest.record, input.bundles))?.capsule;
    pinned = capsule?.settlementContract.scope;
  } catch {
    return undefined;
  }
  if (pinned === undefined || pinned.repository === input.repository) return undefined;
  return {
    code: 'SCOPE_UNRESOLVED',
    message:
      `the latest capsule of '${input.streamId}' (v${latest.record.capsuleVersion}) pins the repository ` +
      `'${pinned.repository}', and repoRoot '${input.repoRoot}' is in the repository '${input.repository}'. A workflow ` +
      'continues in the repository that its capsules pin, so nothing was compiled or recorded. Run prepare with a ' +
      `repoRoot in a checkout of '${pinned.repository}'. If that repository moved or this is a new clone, put the ` +
      `clone back at '${pinned.checkout}', or start a new workflow for the rest of the work.`,
  };
}
