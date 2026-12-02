/**
 * The section-grouped delta between two capsules of one workflow, and the changes that weaken the checks.
 * Arrays of identified items are keyed by their id, so removing a middle task gives one removal.
 * The same two capsules always give the same bytes.
 * A dropped check, a weakened policy and a task change outside the covered tasks are flagged.
 */

import { diffStates } from '../../projections/diff-states.js';
import type { RemitCapsuleV1 } from '../../contract/capsule/remit-capsule.js';
import { capsuleDigest } from '../../contract/capsule/capsule-digest.js';
import type { RunBundleStore } from '../../events/bundle/run-bundle-store.js';
import { WorkflowPreparedData, type WorkflowEvent, type WorkflowPrepared } from '../../events/schemas.js';
import { rowStatusByTask } from '../../projections/guard-input/fold.js';
import { capsuleOfRecord, custodyRefusalOf, type CustodyRefusalCode } from './prepared-custody.js';

/** A section that the diff compares. */
export type CapsuleDiffSection =
  'intent' | 'authority' | 'graph' | 'contracts' | 'settlementContract' | 'knowledge' | 'executionProfile';

/** The sections that the diff compares, in output order. */
export const CAPSULE_DIFF_SECTIONS: readonly CapsuleDiffSection[] = [
  'intent', 'authority', 'graph', 'contracts', 'settlementContract', 'knowledge', 'executionProfile',
];

/** One change of one item or leaf. `taskId` names the task that the change belongs to, when there is one. */
export interface CapsuleDiffEntry {
  readonly kind: 'added' | 'removed' | 'changed';
  readonly path: string;
  readonly taskId?: string;
  readonly deviationIds?: readonly string[];
  readonly from?: unknown;
  readonly to?: unknown;
}

/** The flag codes. Each one refuses the commit of a continuation prepare. */
export type CapsuleDiffFlagCode = 'CHECK_DROPPED' | 'POLICY_WEAKENED' | 'SCOPE_ESCAPE';

export interface CapsuleDiffFlag {
  readonly code: CapsuleDiffFlagCode;
  readonly path: string;
  readonly taskId?: string;
  readonly message: string;
}

export interface CapsuleDiff {
  readonly sections: Readonly<Partial<Record<CapsuleDiffSection, readonly CapsuleDiffEntry[]>>>;
  readonly flags: readonly CapsuleDiffFlag[];
}

/**
 * The tasks that a revision covers, with the deviations that name each one.
 * A completed task no longer needs its checks, so a change to it raises no flag.
 */
export interface CapsuleDiffScope {
  readonly coveredTasks: ReadonlySet<string>;
  readonly deviationsByTask: ReadonlyMap<string, readonly string[]>;
  readonly completedTasks?: ReadonlySet<string>;
}

/**
 * Task paths that hold coordinates of the authored text, not terms. A new plan revision moves them for every task.
 * They stay in the delta and raise no flag.
 */
function isCoordinate(section: CapsuleDiffSection, parts: readonly string[]): boolean {
  return section === 'graph' && parts[0] === 'tasks' && parts[2] === 'taskContext' && parts[3] === 'source';
}

/** The fields that identify an item of an array, in order of preference. */
const ITEM_KEYS: readonly string[] = ['taskId', 'stageId', 'joinId', 'id', 'sourceId', 'reference', 'name'];

const RISK_ORDER: Readonly<Record<string, number>> = { low: 0, medium: 1, high: 2 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The id of an item, or undefined when the item has no identifying field. */
function itemKey(item: unknown): string | undefined {
  if (!isRecord(item)) return typeof item === 'string' ? item : undefined;
  for (const key of ITEM_KEYS) {
    const value = item[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  if (typeof item.from === 'string' && typeof item.to === 'string') return `${item.from}->${item.to}`;
  return undefined;
}

/** Escapes a dot in a path segment, as `diffStates` does. */
function segment(key: string): string {
  return key.replaceAll('\\', '\\\\').replaceAll('.', '\\.');
}

/**
 * Replaces each array whose items all have unique keys by an object keyed by those keys.
 * An array of unique strings becomes a set keyed by each string.
 */
function keyed(value: unknown): unknown {
  if (Array.isArray(value)) {
    const entries: [string, unknown][] = [];
    for (const item of value) {
      const key = itemKey(item);
      if (key === undefined) return value.map(keyed);
      entries.push([key, typeof item === 'string' ? true : keyed(item)]);
    }
    if (entries.length > 0 && new Set(entries.map(([key]) => key)).size === entries.length) return Object.fromEntries(entries);
    return value.map(keyed);
  }
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, keyed(child)]));
  return value;
}

/** The task that a path of one section belongs to, or undefined for a shared path. */
function taskOf(section: CapsuleDiffSection, path: readonly string[], taskIds: ReadonlySet<string>): string | undefined {
  if (section === 'graph' && path[0] === 'tasks' && path[1] !== undefined) return path[1];
  if (section === 'contracts' && (path[0] === 'taskInputs' || path[0] === 'taskResults') && path[1] !== undefined) return path[1];
  if (section === 'settlementContract' && path[0] === 'taskVerification' && path[1] !== undefined) return path[1];
  if (section === 'settlementContract' && path[0] === 'requiredResults' && path[1] !== undefined && taskIds.has(path[1])) return path[1];
  return undefined;
}

/** The value at a path of keys, or undefined when a key is missing. */
function resolve(value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return current;
}

/** Splits an escaped dot path into its segments. */
function split(path: string): string[] {
  return (path.match(/(?:\\.|[^.\\])+/gu) ?? []).map((part) => part.replace(/\\([.\\])/gu, '$1'));
}

/**
 * The shortest prefix of `path` that exists on one side only. A whole added or removed item reports at that prefix.
 */
function collapse(path: readonly string[], present: unknown): string[] {
  for (let depth = 1; depth <= path.length; depth++) {
    if (resolve(present, path.slice(0, depth)) === undefined) return path.slice(0, depth);
  }
  return [...path];
}

/** Diffs one section and groups each whole added or removed item into one entry. */
function sectionEntries(
  section: CapsuleDiffSection, before: unknown, after: unknown, taskIds: ReadonlySet<string>, scope: CapsuleDiffScope,
): CapsuleDiffEntry[] {
  const a = keyed(before);
  const b = keyed(after);
  const delta = diffStates(a ?? {}, b ?? {});
  const entries = new Map<string, CapsuleDiffEntry>();
  const add = (kind: CapsuleDiffEntry['kind'], parts: string[], from?: unknown, to?: unknown): void => {
    const path = parts.map(segment).join('.');
    if (entries.has(`${kind}:${path}`)) return;
    const taskId = taskOf(section, parts, taskIds);
    const deviations = taskId === undefined ? undefined : scope.deviationsByTask.get(taskId);
    entries.set(`${kind}:${path}`, {
      kind,
      path,
      ...(taskId === undefined ? {} : { taskId }),
      ...(deviations === undefined || deviations.length === 0 ? {} : { deviationIds: [...deviations] }),
      ...(kind === 'removed' ? { from: resolve(a, parts) } : {}),
      ...(kind === 'added' ? { to: resolve(b, parts) } : {}),
      ...(kind === 'changed' ? { from, to } : {}),
    });
  };
  for (const path of Object.keys(delta.removed)) add('removed', collapse(split(path), b));
  for (const path of Object.keys(delta.added)) add('added', collapse(split(path), a));
  for (const [path, change] of Object.entries(delta.changed)) add('changed', split(path), change.from, change.to);
  return [...entries.values()].sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : x.kind < y.kind ? -1 : 1));
}

/** The checks that a removal drops: a verification term, a required result, an acceptance line, a rule, a boundary check or a checking stage. */
function droppedCheck(section: CapsuleDiffSection, parts: readonly string[], before: unknown, taskStillPresent: (taskId: string) => boolean): string | undefined {
  if (section === 'settlementContract') {
    if ((parts[0] === 'taskVerification' || parts[0] === 'requiredResults') && parts.length === 1) return `every ${parts[0]} term`;
    if (parts[0] === 'taskVerification' && parts[1] !== undefined && taskStillPresent(parts[1])) return `the verification terms of task ${parts[1]}`;
    if (parts[0] === 'requiredResults' && parts[1] !== undefined && taskStillPresent(parts[1])) return `the required result of task ${parts[1]}`;
    if (parts[0] === 'invariantPolicy' && (parts.length === 1 || parts[1] === 'rules')) return parts[2] === undefined ? 'the invariant policy' : `invariant rule ${parts[2]}`;
    if (parts[0] === 'verificationProfile' && parts[1] === 'boundaryChecks') return 'a boundary check';
    if (parts[0] === 'verificationProfile' && parts.length <= 2) return `the verification profile term ${parts[1] ?? ''}`.trim();
  }
  if (section === 'graph' && parts[0] === 'tasks' && parts[1] !== undefined && parts[2] === 'taskContext' && parts[3] === 'acceptance' && parts[4] !== undefined) {
    return `an acceptance check of task ${parts[1]}`;
  }
  if (section === 'graph' && parts[0] === 'stages' && parts[1] !== undefined) {
    const kind = resolve(keyed(before), [...parts.slice(0, 2), 'kind']);
    if (kind === 'verify' || kind === 'critic') return `the ${kind} stage ${parts[1]}`;
  }
  return undefined;
}

/** The policy weakenings of one changed leaf. */
function weakenedPolicy(section: CapsuleDiffSection, parts: readonly string[], from: unknown, to: unknown): string | undefined {
  const last = parts[parts.length - 1];
  if (section === 'settlementContract' && parts[0] === 'invariantPolicy' && last === 'effect' && from === 'blocking' && to === 'advisory') {
    return `invariant rule ${parts[2] ?? ''} went from blocking to advisory`;
  }
  if (section === 'settlementContract' && parts[0] === 'invariantPolicy' && last === 'mode' && from === 'check' && to === 'audit') {
    return `invariant rule ${parts[2] ?? ''} went from a check to an audit`;
  }
  if (last === 'riskTier' && typeof from === 'string' && typeof to === 'string' && (RISK_ORDER[to] ?? 0) < (RISK_ORDER[from] ?? 0)) {
    return `a risk tier went from ${from} to ${to}`;
  }
  if (last === 'boundaryTouching' && from === true && to === false) return 'a task stopped touching a boundary';
  if (section === 'settlementContract' && parts[0] === 'invariantPolicy' && last === 'scoped' && from === false && to === true) {
    return 'the invariant policy became scoped';
  }
  return undefined;
}

/**
 * Compares capsule N with capsule N+1 of one workflow.
 * `scope` names the tasks that the accepted deviations cover. A task change outside it is a scope escape.
 */
export function diffCapsules(before: RemitCapsuleV1, after: RemitCapsuleV1, scope: CapsuleDiffScope): CapsuleDiff {
  const taskIds = new Set([...before.graph.tasks, ...after.graph.tasks].map((task) => task.taskId));
  const afterTasks = new Set(after.graph.tasks.map((task) => task.taskId));
  const sections: Partial<Record<CapsuleDiffSection, CapsuleDiffEntry[]>> = {};
  const flags: CapsuleDiffFlag[] = [];
  for (const section of CAPSULE_DIFF_SECTIONS) {
    const entries = sectionEntries(section, before[section], after[section], taskIds, scope);
    if (entries.length === 0) continue;
    sections[section] = entries;
    for (const entry of entries) {
      const parts = split(entry.path);
      if ((entry.taskId !== undefined && scope.completedTasks?.has(entry.taskId) === true) || isCoordinate(section, parts)) continue;
      if (entry.kind === 'removed') {
        const dropped = droppedCheck(section, parts, before[section], (taskId) => afterTasks.has(taskId));
        if (dropped !== undefined) flags.push({ code: 'CHECK_DROPPED', path: `${section}.${entry.path}`, ...(entry.taskId === undefined ? {} : { taskId: entry.taskId }), message: `The revision drops ${dropped}.` });
      }
      if (entry.kind === 'changed') {
        const weakened = weakenedPolicy(section, parts, entry.from, entry.to);
        if (weakened !== undefined) flags.push({ code: 'POLICY_WEAKENED', path: `${section}.${entry.path}`, ...(entry.taskId === undefined ? {} : { taskId: entry.taskId }), message: `The revision weakens a policy: ${weakened}.` });
      }
      if (entry.taskId !== undefined && !scope.coveredTasks.has(entry.taskId)) {
        flags.push({ code: 'SCOPE_ESCAPE', path: `${section}.${entry.path}`, taskId: entry.taskId, message: `Task ${entry.taskId} changed, and no accepted deviation covers it.` });
      }
    }
  }
  const unique = new Map(flags.map((flag) => [`${flag.code}:${flag.path}`, flag]));
  return {
    sections,
    flags: [...unique.values()].sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : x.code < y.code ? -1 : 1)),
  };
}

/** The strings of one array field, or none. */
function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/**
 * The tasks that the revisions between two prepared rows cover, and the deviations that name each task.
 * A revision row names its deviations and its affected tasks as two lists, so each affected task gets every deviation of its row.
 * The recompile row of the later capsule adds the tasks that it declared and invalidated.
 */
export function revisionScopeOf(rows: readonly WorkflowEvent[], fromSequence: number, toSequence: number, toCapsuleVersion: number): CapsuleDiffScope {
  const covered = new Set<string>();
  const deviations = new Map<string, string[]>();
  for (const row of rows) {
    if (row.sequence <= fromSequence || row.sequence > toSequence) continue;
    if (row.type === 'design.revised') {
      const ids = stringsOf(row.data?.deviationIds);
      for (const taskId of stringsOf(row.data?.affectedTasks)) {
        covered.add(taskId);
        deviations.set(taskId, [...new Set([...(deviations.get(taskId) ?? []), ...ids])].sort());
      }
    }
    if (row.type === 'capsule.recompiled' && row.data?.capsuleVersion === toCapsuleVersion) {
      for (const taskId of [...stringsOf(row.data.declaredTasks), ...stringsOf(row.data.invalidatedTasks)]) covered.add(taskId);
    }
  }
  return { coveredTasks: covered, deviationsByTask: deviations };
}

/** The delta between two pinned capsules, with the pins that it compares. */
export interface CapsuleDiffReport extends CapsuleDiff {
  readonly from: { readonly capsuleVersion: number; readonly capsuleDigest: string };
  readonly to: { readonly capsuleVersion: number; readonly capsuleDigest: string };
}

/** A diff read that failed, with the custody or diff refusal code. */
export interface CapsuleDiffRefusal {
  readonly code: CustodyRefusalCode | 'CAPSULE_DIFF_REFUSED';
  readonly message: string;
  readonly flags?: readonly CapsuleDiffFlag[];
}

/** The one prepared row of a capsule version, or undefined when none or several match. */
function preparedRowOf(rows: readonly WorkflowEvent[], capsuleVersion: number): { readonly sequence: number; readonly record: WorkflowPrepared } | undefined {
  const matches = rows.filter((row) => row.type === 'workflow.prepared' && row.data?.capsuleVersion === capsuleVersion);
  const row = matches[0];
  if (matches.length !== 1 || row === undefined) return undefined;
  const parsed = WorkflowPreparedData.safeParse(row.data);
  return parsed.success ? { sequence: row.sequence, record: parsed.data } : undefined;
}

/** Reads one pinned capsule from custody and checks that it belongs to the addressed stream. */
async function pinnedCapsule(
  streamId: string, record: WorkflowPrepared, bundles: Pick<RunBundleStore, 'resolve'>,
): Promise<RemitCapsuleV1 | CapsuleDiffRefusal> {
  let bundle: Awaited<ReturnType<typeof capsuleOfRecord>>;
  try {
    bundle = await capsuleOfRecord(record, bundles);
  } catch (error) {
    return { code: custodyRefusalOf(error), message: error instanceof Error ? error.message : String(error) };
  }
  if (bundle === undefined) return { code: 'CUSTODY_CORRUPT', message: `Capsule v${record.capsuleVersion} names no custody bundle.` };
  if (bundle.capsule.identity.workflowId !== streamId) {
    return { code: 'OUT_OF_SCOPE', message: `Capsule v${record.capsuleVersion} names workflow '${bundle.capsule.identity.workflowId}', not '${streamId}'.` };
  }
  return bundle.capsule;
}

/** The tasks that the rows up to a sequence show complete. */
function completedTasksOf(rows: readonly WorkflowEvent[], through: number): ReadonlySet<string> {
  const done = new Set<string>();
  for (const [taskId, status] of rowStatusByTask(rows.filter((row) => row.sequence <= through))) {
    if (status === 'complete') done.add(taskId);
  }
  return done;
}

/** True when a pinned read returned a refusal. */
function isRefusal(value: RemitCapsuleV1 | CapsuleDiffRefusal): value is CapsuleDiffRefusal {
  return 'code' in value && 'message' in value;
}

/**
 * The diff of a continuation prepare: the prior pinned capsule against the fresh compile.
 * The recompiled tasks and the pending revisions cover the change. A flag refuses with CAPSULE_DIFF_REFUSED.
 */
export async function continuationCapsuleDiff(
  rows: readonly WorkflowEvent[], priorCapsuleVersion: number, next: RemitCapsuleV1, recompiledTasks: readonly string[],
  bundles: Pick<RunBundleStore, 'resolve'>,
): Promise<{ readonly ok: true; readonly report: CapsuleDiffReport } | { readonly ok: false; readonly refusal: CapsuleDiffRefusal }> {
  const streamId = next.identity.workflowId;
  const prior = preparedRowOf(rows, priorCapsuleVersion);
  if (prior === undefined) {
    return { ok: false, refusal: { code: 'PREPARED_DETAIL_UNAVAILABLE', message: `No one prepared row names capsule v${priorCapsuleVersion}.` } };
  }
  const before = await pinnedCapsule(streamId, prior.record, bundles);
  if (isRefusal(before)) return { ok: false, refusal: before };
  const scope = revisionScopeOf(rows, prior.sequence, Number.MAX_SAFE_INTEGER, next.identity.capsuleVersion);
  const covered = new Set([...scope.coveredTasks, ...recompiledTasks]);
  const diff = diffCapsules(before, next, { coveredTasks: covered, deviationsByTask: scope.deviationsByTask, completedTasks: completedTasksOf(rows, Number.MAX_SAFE_INTEGER) });
  const report: CapsuleDiffReport = {
    from: { capsuleVersion: priorCapsuleVersion, capsuleDigest: prior.record.capsuleDigest },
    to: { capsuleVersion: next.identity.capsuleVersion, capsuleDigest: capsuleDigest(next) },
    ...diff,
  };
  if (diff.flags.length > 0) {
    return { ok: false, refusal: { code: 'CAPSULE_DIFF_REFUSED', message: [...new Set(diff.flags.map((flag) => flag.message))].join(' '), flags: diff.flags } };
  }
  return { ok: true, report };
}

/**
 * The diff between two recorded capsules of one stream, read from custody alone. It appends no event and refuses nothing for a flag.
 * The revisions between the two prepared rows cover the change.
 */
export async function recordedCapsuleDiff(
  streamId: string, rows: readonly WorkflowEvent[], fromVersion: number, toVersion: number, bundles: Pick<RunBundleStore, 'resolve'>,
): Promise<{ readonly ok: true; readonly report: CapsuleDiffReport } | { readonly ok: false; readonly refusal: CapsuleDiffRefusal }> {
  const from = preparedRowOf(rows, fromVersion);
  const to = preparedRowOf(rows, toVersion);
  if (from === undefined || to === undefined) {
    return { ok: false, refusal: { code: 'PREPARED_DETAIL_UNAVAILABLE', message: `No one prepared row names capsule v${from === undefined ? fromVersion : toVersion}.` } };
  }
  const before = await pinnedCapsule(streamId, from.record, bundles);
  if (isRefusal(before)) return { ok: false, refusal: before };
  const after = await pinnedCapsule(streamId, to.record, bundles);
  if (isRefusal(after)) return { ok: false, refusal: after };
  const scope = {
    ...revisionScopeOf(rows, Math.min(from.sequence, to.sequence), Math.max(from.sequence, to.sequence), toVersion),
    completedTasks: completedTasksOf(rows, to.sequence),
  };
  return {
    ok: true,
    report: {
      from: { capsuleVersion: fromVersion, capsuleDigest: from.record.capsuleDigest },
      to: { capsuleVersion: toVersion, capsuleDigest: to.record.capsuleDigest },
      ...diffCapsules(before, after, scope),
    },
  };
}
