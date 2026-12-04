/**
 * The design unit store is a fold of the ledger and the bundle store.
 * Each `workflow.prepared` row adds the units of its bundle. A new unit gets the state `approved`, with that row as its trigger.
 * A unit that a later row pins again takes the new content and keeps its state.
 *
 * A new design version marks each earlier version of a unit with a changed text as `revised`.
 * A unit that the plan of a later workflow supersedes gets the state `superseded` in the rows of that later workflow.
 * The lifecycle table of the contract picks each state. A unit that the row also supersedes is `superseded`, not `revised`.
 * The states `revised` and `superseded` are terminal. The terminal state of a unit in another stream is its state before the row, at prepare or at settle.
 *
 * Prepare runs the same fold step in the commit that pins the capsule, so a rebuild gives the same rows.
 * The store keeps a fold position for each stream, and a backfill folds only the ledger rows after it.
 *
 * A row whose custody is missing or corrupt, or whose data does not parse, marks its stream incomplete. Only a rebuild throws on it.
 * A read of the store gives the fold position with the rows, so a caller can see that a stream lacks units.
 *
 * Each `execution.settled` row folds its settlement bundle into the states and the results of its design version.
 * The decision rows and the revision row of its settle call add related rows to the history of their tasks, and no state row.
 * Settle runs that fold step in its commit, and a rebuild runs it on the same row and bundle.
 */
import {
  DesignUnitLinkV1Schema,
  DesignUnitResultV1Schema,
  DesignUnitStateV1Schema,
  DesignUnitV1Schema,
  type DesignUnitLinkV1,
  type DesignUnitResultV1,
  type DesignUnitStateV1,
  type DesignUnitV1,
} from '@lvlup-sw/strategos-contracts';
import { z } from 'zod';
import { PREPARE_COMPILER_VERSION } from '../../../contract/capsule/compiler-version.js';
import type { PreparedBundleV1 } from '../../../contract/capsule/prepared-bundle.js';
import { canonicalJson } from '../../../contract/request-context.js';
import { ContentAddressedStoreError } from '../../../storage/artifacts/content-addressed-store.js';
import type { RunBundleStore } from '../../../events/bundle/run-bundle-store.js';
import { WorkflowPreparedData, type WorkflowPrepared } from '../../../events/schemas.js';
import type { EventStore } from '../../../events/store.js';
import {
  EMPTY_DESIGN_UNIT_ROWS,
  type CommittedRow,
  type DesignUnitFold,
  type DesignUnitFoldPosition,
  type DesignUnitRow,
  type DesignUnitRowSet,
  type DesignUnitStateOfStream,
} from '../../../storage/sqlite/design-unit-rows.js';
import { capsuleOfRecord, CustodyCorruptError } from '../../../workflow/capsule/prepared-custody.js';
import {
  foldSettledUnits,
  isRelatedRow,
  proposedDeviationsOf,
  settledBatchOf,
  settledBundleRefOf,
  SETTLED_TYPE,
} from './settled.js';
import { initialUnitState, isInitialState, isTerminalState, nextUnitState, stateOrder, type UnitFacts } from './lifecycle.js';
import { designUnitsOfBundle, designVersionNumber, type PreparedDesignUnits } from './units.js';

/** The ledger row that pins a capsule. It is the one row that this fold reads. */
const PREPARED_TYPE = 'workflow.prepared';

/** Each state row of one unit reference in every stream, in the order of time. */
export type DesignUnitStatesOf = (reference: string) => readonly DesignUnitStateOfStream[];

/**
 * The first terminal state row of a unit, or `undefined` when the unit is live.
 * With `asOf`, only a row at or before that time counts. A row of the stream `except` does not count.
 */
export function terminalStateOf(
  statesOf: DesignUnitStatesOf, reference: string, options: { readonly asOf?: string; readonly except?: string } = {},
): DesignUnitStateOfStream | undefined {
  return statesOf(reference).find(state => isTerminalState(state.state) && state.streamId !== options.except
    && (options.asOf === undefined || state.timestamp <= options.asOf));
}

/**
 * The terminal state of a unit in the other streams for a fold step of `feature` at the time `asOf`, or `undefined`.
 * The rows of `feature` come from the fold itself, so the reader reads only the rows of the other streams.
 */
function terminalInOtherStreams(
  statesOf: DesignUnitStatesOf | undefined, feature: string, asOf: string,
): ((reference: string) => string | undefined) | undefined {
  if (statesOf === undefined) return undefined;
  return reference => terminalStateOf(statesOf, reference, { asOf, except: feature })?.state;
}

/** The parts of a unit reference: the feature, the unit id and the optional design version. */
export interface UnitReferenceParts {
  readonly feature: string;
  readonly id: string;
  readonly version?: number;
}

/** The parts of a unit reference `<feature>#<id>` or `<feature>#<id>@<version>`, or `undefined` for another form. */
export function parseUnitReference(reference: string): UnitReferenceParts | undefined {
  const match = /^([^\s#@]+)#([^\s#@]+)(?:@([1-9][0-9]{0,8}))?$/.exec(reference);
  if (match?.[1] === undefined || match[2] === undefined) return undefined;
  return { feature: match[1], id: match[2], ...(match[3] === undefined ? {} : { version: Number(match[3]) }) };
}

/** The stored rows of one stream, as a resolver of unit references reads them. */
export type DesignUnitRowsOf = (feature: string) => DesignUnitRowSet;

/**
 * The exact reference of the unit that `reference` names, or `undefined` when the store holds no such unit.
 * A reference with no version names the newest design version.
 * With `asOf`, only a unit approved at or before that time counts. Thus a rebuild resolves a reference as the commit did.
 */
export function resolveUnitReference(rowsOf: DesignUnitRowsOf, reference: string, asOf?: string): string | undefined {
  const parts = parseUnitReference(reference);
  if (parts === undefined) return undefined;
  const rows = rowsOf(parts.feature);
  const approvedAt = new Map<string, string>();
  for (const state of rows.states) {
    if (isInitialState(state.state) && !approvedAt.has(state.reference)) approvedAt.set(state.reference, state.timestamp);
  }
  let best: DesignUnitRow | undefined;
  for (const unit of rows.units) {
    if (unit.unitId !== parts.id || (parts.version !== undefined && unit.designVersion !== parts.version)) continue;
    const approved = approvedAt.get(unit.reference);
    if (asOf !== undefined && (approved === undefined || approved > asOf)) continue;
    if (best === undefined || unit.designVersion > best.designVersion) best = unit;
  }
  return best?.reference;
}

/** The stored row of one unit. */
function unitRow(unit: DesignUnitV1): DesignUnitRow {
  return { reference: unit.reference, kind: unit.kind, unitId: unit.id, designVersion: unit.designVersion,
    title: unit.title, digest: unit.digest, unit: canonicalJson(unit) };
}

/**
 * The error of a fold step whose `supersedes` value names no unit of the store.
 * Prepare refuses the plan with it as `PLAN_UNSOUND`, because the store changed after the check of the plan.
 */
export class UnresolvedSupersedesError extends Error {
  readonly code: 'UNRESOLVED_SUPERSEDES' = 'UNRESOLVED_SUPERSEDES';
  readonly references: readonly string[];
  constructor(references: readonly string[]) {
    super(references.length === 1 ? `The supersedes value ${references.join('')} names no unit of the store.`
      : `Each of the supersedes values ${references.join(', ')} names no unit of the store.`);
    this.name = 'UnresolvedSupersedesError';
    this.references = references;
  }
}

/** The exact references that each superseding unit names, or an empty map when the fold resolves no reference. */
function resolvedSupersedes(built: PreparedDesignUnits, resolve: ((reference: string) => string | undefined) | undefined): Map<string, string[]> {
  const resolved = new Map<string, string[]>();
  if (resolve === undefined) return resolved;
  const unresolved: string[] = [];
  for (const entry of built.supersedes ?? []) {
    const targets: string[] = [];
    for (const reference of entry.references) {
      const target = resolve(reference);
      if (target === undefined) unresolved.push(reference);
      else targets.push(target);
    }
    resolved.set(entry.from, [...new Set(targets)]);
  }
  if (unresolved.length > 0) throw new UnresolvedSupersedesError(unresolved);
  return resolved;
}

/**
 * One fold step: the rows after the prepared row `trigger` pinned the units `built`.
 * `resolve` gives the exact reference of each `supersedes` value. With no `resolve`, the step leaves the `supersedes` entries out.
 * Only the read of an earlier workflow during a rebuild leaves them out, because that read needs only its units and approvals.
 *
 * `terminal` gives the terminal state of a unit in another stream, or `undefined`. That state is the state of the unit before the row.
 * A unit that the row pins first has no state in another stream before the row, so the step does not ask `terminal` for it.
 * The lifecycle table picks each new state from the facts of the unit at the row and its state before the row.
 * `ownState` gives the state of a resolved unit of another stream in its own stream before the row.
 * With no `ownState`, such a unit has the initial state before the row, because the resolution gives only an approved unit.
 */
export function foldPreparedUnits(
  current: DesignUnitRowSet, trigger: CommittedRow, built: PreparedDesignUnits,
  resolve?: (reference: string) => string | undefined, terminal: (reference: string) => string | undefined = () => undefined,
  ownState?: (reference: string) => string | undefined,
): DesignUnitRowSet {
  const superseding = resolvedSupersedes(built, resolve);
  const rows = built.units.map((unit) => {
    const targets = superseding.get(unit.reference);
    return unitRow(targets === undefined ? unit : DesignUnitV1Schema.parse({ ...unit, supersedes: targets }));
  });
  const pinned = new Map(rows.map(row => [row.reference, row]));
  const known = new Set(current.units.map(row => row.reference));
  const added = rows.filter(row => !known.has(row.reference));
  const supersedesLinks = [...superseding].flatMap(([from, targets]) => targets.map(to => ({ kind: 'supersedes', from, to })));
  const stateRows = touchedUnits(current, added, superseding).flatMap(({ reference, facts, fromOtherStream }) => {
    const elsewhere = facts['unit.pinned'] === true ? undefined : terminal(reference);
    const before = elsewhere ?? stateInStream(current, reference) ?? (fromOtherStream ? ownState?.(reference) ?? initialUnitState() : undefined);
    const state = nextUnitState(before, trigger.type, facts);
    return state === undefined ? [] : [{ reference, state, sequence: trigger.sequence, eventType: trigger.type, timestamp: trigger.timestamp }];
  });
  return {
    ...current,
    units: [...current.units.map(row => pinned.get(row.reference) ?? row), ...added],
    links: [...current.links.filter(link => !pinned.has(link.from)), ...built.links.map(({ kind, from, to }) => ({ kind, from, to })),
      ...supersedesLinks],
    states: [...current.states, ...stateRows.sort((a, b) => stateOrder(a.state) - stateOrder(b.state))],
  };
}

/** One unit that a prepared row touches: its reference, its facts, and whether it is a unit of another stream. */
interface TouchedUnit {
  readonly reference: string;
  readonly facts: UnitFacts;
  readonly fromOtherStream: boolean;
}

/**
 * Each unit that a prepared row touches, with its facts at that row.
 * These are the units that the row pins first, the earlier versions whose text a pinned unit changes, and the units that `supersedes` names.
 * A unit that `supersedes` names takes the position of its `supersedes` value, so the state rows keep the order of the values.
 */
function touchedUnits(current: DesignUnitRowSet, added: readonly DesignUnitRow[], superseding: ReadonlyMap<string, readonly string[]>): TouchedUnit[] {
  const named = new Set([...superseding.values()].flat());
  const own = new Set(current.units.map(row => row.reference));
  const touched = new Map<string, { readonly pinned: boolean; readonly textChanged: boolean }>();
  const touch = (reference: string, pinned: boolean, textChanged: boolean) => {
    touched.delete(reference);
    touched.set(reference, { pinned, textChanged });
  };
  for (const row of added) touch(row.reference, true, false);
  for (const old of current.units) {
    if (added.some(row => row.unitId === old.unitId && old.designVersion < row.designVersion && row.digest !== old.digest)) touch(old.reference, false, true);
  }
  for (const reference of named) touch(reference, touched.get(reference)?.pinned ?? false, touched.get(reference)?.textChanged ?? false);
  return [...touched].map(([reference, { pinned, textChanged }]) => ({
    reference,
    facts: { 'unit.pinned': pinned, 'unit.textChanged': textChanged, 'unit.namedInSupersedes': named.has(reference) },
    fromOtherStream: !own.has(reference) && !added.some(row => row.reference === reference),
  }));
}

/**
 * The state of a unit in the rows of its own stream as of the time `asOf`, or `undefined`.
 * It is the terminal state when the unit has one, or else its newest state.
 */
export function stateInOwnStream(rowsOf: DesignUnitRowsOf, reference: string, asOf: string): string | undefined {
  const feature = parseUnitReference(reference)?.feature;
  if (feature === undefined) return undefined;
  const rows = rowsOf(feature);
  return stateInStream({ ...rows, states: rows.states.filter(state => state.timestamp <= asOf) }, reference);
}

/** The state of a unit in the rows of this stream: its terminal state when it has one, or else its newest state. */
function stateInStream(current: DesignUnitRowSet, reference: string): string | undefined {
  let state: string | undefined;
  for (const row of current.states) {
    if (row.reference === reference && !isTerminalState(state)) state = row.state;
  }
  return state;
}

/**
 * The fold step of a prepare commit, or `undefined` for a bundle with no units.
 * The units are built before the transaction, so a unit that the contract refuses fails the prepare before custody.
 * The step resolves each `supersedes` value against `rowsOf` as of the prepared row, inside the write transaction.
 */
export function preparedUnitFold(
  feature: string, bundle: PreparedBundleV1, rowsOf: DesignUnitRowsOf, statesOf?: DesignUnitStatesOf,
): DesignUnitFold | undefined {
  const built = designUnitsOfBundle(feature, bundle);
  if (built === undefined) return undefined;
  return (current, committed) => {
    const trigger = [...committed].reverse().find(row => row.type === PREPARED_TYPE);
    if (trigger === undefined) throw new Error('A design unit fold needs the prepared row of its commit.');
    return foldPreparedUnits(current, trigger, built, reference => resolveUnitReference(rowsOf, reference, trigger.timestamp),
      terminalInOtherStreams(statesOf, feature, trigger.timestamp), reference => stateInOwnStream(rowsOf, reference, trigger.timestamp));
  };
}

/** The ledger rows of one stream, as the fold reads them. */
type LedgerRows = readonly { readonly sequence: number; readonly type: string; readonly timestamp: string; readonly data?: unknown }[];

/** The rows of an earlier workflow, folded from its ledger, for the resolution of a `supersedes` value. */
export type EarlierWorkflowRows = (feature: string) => Promise<DesignUnitRowSet>;

/** One ledger row that a fold did not read: its ledger sequence, its capsule version and the reason. A row whose data does not parse can have no capsule version. */
export interface DesignUnitFoldIssue {
  readonly sequence: number;
  readonly capsuleVersion?: number;
  readonly reason: string;
}

/** The name of the row of an issue in a message: its capsule version, or its ledger sequence alone. */
function issueRow(issue: DesignUnitFoldIssue): string {
  return issue.capsuleVersion === undefined ? `the ledger row at sequence ${issue.sequence}`
    : `capsule v${issue.capsuleVersion} at sequence ${issue.sequence}`;
}

/** The error of a strict fold. It names each ledger row that the fold did not read. */
export class DesignUnitFoldError extends Error {
  readonly code: 'DESIGN_UNIT_FOLD_INCOMPLETE' = 'DESIGN_UNIT_FOLD_INCOMPLETE';
  readonly issues: readonly DesignUnitFoldIssue[];
  constructor(streamId: string, issues: readonly DesignUnitFoldIssue[]) {
    const list = issues.map(issue => `${issueRow(issue)}: ${issue.reason}`).join('; ');
    super(`The design unit fold of '${streamId}' cannot read ${issues.length} ledger record(s): ${list}`);
    this.name = 'DesignUnitFoldError';
    this.issues = issues;
  }
}

/** The rows of one fold, and each ledger row that the fold did not read. */
interface LedgerFold {
  readonly rows: DesignUnitRowSet;
  readonly issues: readonly DesignUnitFoldIssue[];
}

/** The rows that a fold starts from, and the last ledger sequence that those rows hold. The fold reads only the rows after it. */
interface FoldStart {
  readonly rows: DesignUnitRowSet;
  readonly after: number;
}

/** The units of one bundle, or the reason that the fold cannot read them. */
type BundleUnits = { readonly built: PreparedDesignUnits | undefined } | { readonly reason: string };

/** How a fold reads one ledger row: no units, a prepared record of the current compiler, or a prepared row that does not parse. */
type PreparedRowRead =
  | { readonly kind: 'other' }
  | { readonly kind: 'record'; readonly record: WorkflowPrepared }
  | { readonly kind: 'corrupt'; readonly reason: string; readonly capsuleVersion?: number };

/**
 * Reads one ledger row for the fold.
 * A prepared row that names another compiler holds no units.
 * A prepared row whose data does not parse, and that names no other compiler, is corrupt.
 * The fold cannot say that a corrupt row holds no units.
 */
function readPreparedRow(row: LedgerRows[number]): PreparedRowRead {
  if (row.type !== PREPARED_TYPE) return { kind: 'other' };
  const parsed = WorkflowPreparedData.safeParse(row.data);
  if (parsed.success) return parsed.data.compilerVersion === PREPARE_COMPILER_VERSION ? { kind: 'record', record: parsed.data } : { kind: 'other' };
  const raw: unknown = row.data;
  const fields = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? new Map(Object.entries(raw)) : new Map<string, unknown>();
  const compiler = fields.get('compilerVersion');
  if (typeof compiler === 'string' && compiler !== PREPARE_COMPILER_VERSION) return { kind: 'other' };
  const version = fields.get('capsuleVersion');
  const capsuleVersion = typeof version === 'number' && Number.isSafeInteger(version) && version >= 1 ? version : undefined;
  return { kind: 'corrupt', reason: `The prepared record does not parse: ${parsed.error.issues.map(issue => issue.message).join('; ')}`,
    ...(capsuleVersion === undefined ? {} : { capsuleVersion }) };
}

/** Reads the units of one prepared record. Missing or corrupt custody, or a bundle whose units do not parse, gives a reason. */
async function unitsOfRecord(feature: string, record: WorkflowPrepared, bundles: Pick<RunBundleStore, 'resolve'>): Promise<BundleUnits> {
  let bundle: PreparedBundleV1 | undefined;
  try {
    bundle = await capsuleOfRecord(record, bundles);
  } catch (error) {
    if (error instanceof CustodyCorruptError) return { reason: error.message };
    throw error;
  }
  if (bundle === undefined) return { built: undefined };
  try {
    return { built: designUnitsOfBundle(feature, bundle) };
  } catch (error) {
    return { reason: `The units of the bundle do not parse: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** The capsule version that a settlement row names, or 0 when the row names none. */
function settledCapsuleVersion(data: unknown): number {
  const settled = z.object({ capsuleVersion: z.number() }).safeParse(data);
  return settled.success ? settled.data.capsuleVersion : 0;
}

/**
 * The design version that a settlement row settled, from the newest earlier prepared row of the same capsule version.
 * The result is `undefined` when the ledger holds no such row.
 */
function settledDesignVersion(rows: LedgerRows, row: LedgerRows[number]): number | undefined {
  const settled = z.object({ capsuleVersion: z.number() }).safeParse(row.data);
  if (!settled.success) return undefined;
  for (const entry of [...rows].reverse()) {
    if (entry.sequence >= row.sequence || entry.type !== PREPARED_TYPE) continue;
    const record = WorkflowPreparedData.safeParse(entry.data);
    if (record.success && record.data.capsuleVersion === settled.data.capsuleVersion) return designVersionNumber(record.data.designVersion);
  }
  return undefined;
}

/**
 * True when a settlement row can change the folded rows. The rows must hold a unit, and a unit of the settled design version when the ledger names it.
 * A row that cannot change a unit is not read from custody.
 */
function canFoldSettlement(folded: DesignUnitRowSet, rows: LedgerRows, row: LedgerRows[number]): boolean {
  if (folded.units.length === 0) return false;
  const version = settledDesignVersion(rows, row);
  return version === undefined || folded.units.some(unit => unit.designVersion === version);
}

/** The message of an error, for the reason of a fold issue. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
/**
 * The fold step of one settlement row of a ledger, or the rows as they are for a record from before settlement custody.
 * The step reads the settlement bundle from custody only when the row can change a unit.
 * `statesOf` gives the stored states of the other streams. A unit that another stream holds as terminal at the row keeps that state.
 * Missing or corrupt custody, or a record or a bundle that does not parse, then gives a reason, as for a prepared row.
 * Each other error throws.
 */
async function foldSettlementRow(
  feature: string, folded: DesignUnitRowSet, rows: LedgerRows, row: LedgerRows[number], bundles: Pick<RunBundleStore, 'resolve'>,
  statesOf: DesignUnitStatesOf | undefined,
): Promise<{ readonly rows: DesignUnitRowSet } | { readonly reason: string }> {
  if (!canFoldSettlement(folded, rows, row)) return { rows: folded };
  let ref: ReturnType<typeof settledBundleRefOf>;
  try {
    ref = settledBundleRefOf(row.data);
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    return { reason: `The settlement record does not parse: ${messageOf(error)}` };
  }
  if (ref === undefined) return { rows: folded };
  let document: unknown;
  try {
    document = JSON.parse((await bundles.resolve(ref.digest)).toString('utf8'));
  } catch (error) {
    if (!isCustodyError(error) && !(error instanceof SyntaxError)) throw error;
    return { reason: `Settlement custody bytes are missing or invalid: ${messageOf(error)}` };
  }
  let batch: ReturnType<typeof settledBatchOf>;
  try {
    batch = settledBatchOf(row.data, document);
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    return { reason: `The settlement bundle does not parse: ${messageOf(error)}` };
  }
  const before = rows.filter(entry => entry.sequence < row.sequence);
  const related = before.filter(entry => isRelatedRow(entry, batch.operationId));
  const elsewhere = (reference: string) => (statesOf === undefined ? undefined
    : terminalStateOf(statesOf, reference, { asOf: row.timestamp, except: feature })?.state);
  return { rows: foldSettledUnits(folded, batch, row, related, proposedDeviationsOf(before), elsewhere) };
}
/**
 * The fold of one ledger. With no `earlier`, the fold leaves each `supersedes` entry out.
 * The fold reads only the rows after `start.after`, onto `start.rows`.
 * A prepared or settlement row that the fold cannot read gives an issue, and the fold goes on with the next row.
 * A prepared row whose data does not parse also gives an issue.
 * A row whose `supersedes` value names no unit that the fold can read keeps its units without the `supersedes` entries, and gives an issue.
 *
 * `statesOf` gives the stored states of the other streams. The terminal state of a unit in another stream is its state before the row.
 * With no `statesOf`, the fold reads no terminal state of another stream, also not in the own stream of a `supersedes` target.
 */
async function foldLedger(
  feature: string, rows: LedgerRows, bundles: Pick<RunBundleStore, 'resolve'>, earlier: EarlierWorkflowRows | undefined,
  start: FoldStart = { rows: EMPTY_DESIGN_UNIT_ROWS, after: 0 }, statesOf?: DesignUnitStatesOf,
): Promise<LedgerFold> {
  let folded = start.rows;
  const issues: DesignUnitFoldIssue[] = [];
  for (const row of rows) {
    if (row.sequence <= start.after) continue;
    if (row.type === SETTLED_TYPE) {
      const settled = await foldSettlementRow(feature, folded, rows, row, bundles, statesOf);
      if ('reason' in settled) issues.push({ sequence: row.sequence, capsuleVersion: settledCapsuleVersion(row.data), reason: settled.reason });
      else folded = settled.rows;
      continue;
    }
    const read = readPreparedRow(row);
    if (read.kind === 'other') continue;
    if (read.kind === 'corrupt') {
      issues.push({ sequence: row.sequence, reason: read.reason, ...(read.capsuleVersion === undefined ? {} : { capsuleVersion: read.capsuleVersion }) });
      continue;
    }
    const record = read.record;
    const units = await unitsOfRecord(feature, record, bundles);
    if ('reason' in units) {
      issues.push({ sequence: row.sequence, capsuleVersion: record.capsuleVersion, reason: units.reason });
      continue;
    }
    const built = units.built;
    if (built === undefined) continue;
    const terminal = terminalInOtherStreams(statesOf, feature, row.timestamp);
    if (earlier === undefined) {
      folded = foldPreparedUnits(folded, row, built, undefined, terminal);
      continue;
    }
    const targets = new Map<string, DesignUnitRowSet>();
    for (const entry of built.supersedes ?? []) {
      for (const reference of entry.references) {
        const target = parseUnitReference(reference)?.feature;
        if (target !== undefined && !targets.has(target)) targets.set(target, await earlier(target));
      }
    }
    const rowsOf: DesignUnitRowsOf = (target) => targets.get(target) ?? EMPTY_DESIGN_UNIT_ROWS;
    const resolve = (reference: string) => resolveUnitReference(rowsOf, reference, row.timestamp);
    const unresolved = (built.supersedes ?? []).flatMap(entry => entry.references).filter(reference => resolve(reference) === undefined);
    if (unresolved.length > 0) {
      issues.push({ sequence: row.sequence, capsuleVersion: record.capsuleVersion,
        reason: `The supersedes value(s) ${unresolved.join(', ')} name no unit that the fold can read.` });
      folded = foldPreparedUnits(folded, row, built, undefined, terminal);
      continue;
    }
    folded = foldPreparedUnits(folded, row, built, resolve, terminal, (reference) => {
      const state = stateInOwnStream(rowsOf, reference, row.timestamp);
      return statesOf === undefined && isTerminalState(state) ? undefined : state;
    });
  }
  return { rows: folded, issues };
}

/** The tolerant fold of an earlier workflow from its own ledger. A row that the fold cannot read does not stop it. */
function earlierFromLedger(eventStore: EventStore, bundles: Pick<RunBundleStore, 'resolve'>): EarlierWorkflowRows {
  const statesOf: DesignUnitStatesOf = reference => eventStore.readDesignUnitStatesOf(reference);
  return async (feature) => (await foldLedger(feature, await eventStore.query(feature), bundles, undefined, undefined, statesOf)).rows;
}

/**
 * The rows of one stream, folded from its ledger rows and the bundle store.
 * A prepared row of another compiler holds no units. Missing or corrupt custody throws a `DesignUnitFoldError` that names each such row.
 * `earlier` gives the rows of each workflow that a `supersedes` value names. A plan with such a value and no `earlier` throws.
 */
export async function designUnitRowsFromLedger(
  feature: string,
  rows: LedgerRows,
  bundles: Pick<RunBundleStore, 'resolve'>,
  earlier?: EarlierWorkflowRows,
): Promise<DesignUnitRowSet> {
  const missing: EarlierWorkflowRows = async () => {
    throw new Error('A rebuild of a plan with supersedes needs the rows of the earlier workflows.');
  };
  const fold = await foldLedger(feature, rows, bundles, earlier ?? missing);
  if (fold.issues.length > 0) throw new DesignUnitFoldError(feature, fold.issues);
  return fold.rows;
}

/**
 * Rebuilds the store of one stream from the ledger and the bundle store, and returns the new rows.
 * An earlier workflow that a `supersedes` value names is folded from its own ledger, so the rebuild reads no stored row.
 * A rebuild is loud. When the fold cannot read a prepared row, it throws a `DesignUnitFoldError` that names each such row, and writes nothing.
 * A successful rebuild marks the fold of the stream complete up to the last row that it read.
 */
export async function rebuildDesignUnits(eventStore: EventStore, streamId: string, bundles?: Pick<RunBundleStore, 'resolve'>): Promise<DesignUnitRowSet> {
  const custody = bundles ?? eventStore.bundleStore;
  const ledger = await eventStore.query(streamId);
  const fold = await foldLedger(streamId, ledger, custody, earlierFromLedger(eventStore, custody), undefined,
    reference => eventStore.readDesignUnitStatesOf(reference));
  if (fold.issues.length > 0) throw new DesignUnitFoldError(streamId, fold.issues);
  eventStore.replaceDesignUnits(streamId, fold.rows, { sequence: ledger.at(-1)?.sequence ?? 0, complete: true });
  return fold.rows;
}

/**
 * True when a ledger row can change the units of a stream.
 * This is a settlement row, a prepared row of the current compiler, or a prepared row that does not parse.
 */
function canChangeUnits(row: LedgerRows[number]): boolean {
  return row.type === SETTLED_TYPE || readPreparedRow(row).kind !== 'other';
}

/** The next fold position: incomplete when the earlier position or this fold is incomplete. The first reason stays. */
function nextPosition(stored: DesignUnitFoldPosition | undefined, sequence: number, issues: readonly DesignUnitFoldIssue[]): DesignUnitFoldPosition {
  if (stored !== undefined && !stored.complete) return { ...stored, sequence };
  const first = issues[0];
  if (first === undefined) return { sequence, complete: true };
  return { sequence, complete: false, reason: first.reason, ...(first.capsuleVersion === undefined ? {} : { capsuleVersion: first.capsuleVersion }) };
}

/**
 * The rows of an earlier workflow for a backfill: the stored rows, after a backfill of that workflow.
 * The backfill reads only the ledger rows after the stored position, so it reads no custody of an older capsule version.
 * `seen` holds each stream that this backfill already folded, so a cycle of `supersedes` values ends.
 */
function earlierFromStore(eventStore: EventStore, bundles: Pick<RunBundleStore, 'resolve'>, seen: Set<string>): EarlierWorkflowRows {
  return async (feature) => {
    if (!seen.has(feature)) await backfillStream(eventStore, feature, bundles, seen);
    return eventStore.readDesignUnits(feature);
  };
}

/** One backfill of one stream, as `backfillDesignUnits` describes. `seen` holds each stream that the backfill already folded. */
async function backfillStream(
  eventStore: EventStore, streamId: string, custody: Pick<RunBundleStore, 'resolve'>, seen: Set<string>, read?: LedgerRows,
): Promise<void> {
  seen.add(streamId);
  const stored = eventStore.readDesignUnitFoldPosition(streamId);
  if (read === undefined && stored !== undefined && await eventStore.tailSequence(streamId) <= stored.sequence) return;
  const ledger = read ?? await eventStore.query(streamId);
  const after = stored?.sequence ?? 0;
  const last = ledger.at(-1)?.sequence;
  if (last === undefined || last <= after) return;
  const pending = ledger.filter(row => row.sequence > after);
  if (!pending.some(canChangeUnits)) {
    eventStore.advanceDesignUnits(streamId, stored?.sequence, undefined, nextPosition(stored, last, []));
    return;
  }
  const start = stored === undefined ? EMPTY_DESIGN_UNIT_ROWS : eventStore.readDesignUnits(streamId);
  const fold = await foldLedger(streamId, ledger, custody, earlierFromStore(eventStore, custody, seen), { rows: start, after },
    reference => eventStore.readDesignUnitStatesOf(reference));
  eventStore.advanceDesignUnits(streamId, stored?.sequence, fold.rows, nextPosition(stored, last, fold.issues));
}
/**
 * Folds the ledger rows of one stream after its stored fold position into the store.
 * A stream with no position, such as a stream prepared before the store existed, is folded from the start of its ledger once.
 * Each later call folds only the rows after the position. The position moves also for a stream whose plans hold no units.
 * An earlier workflow that a `supersedes` value names is backfilled first, and the fold reads its stored rows.
 *
 * Missing or corrupt custody of a row does not throw. The fold writes each unit that it can read and marks the stream incomplete.
 * A later call then folds only the rows after the position, and the stream stays incomplete until a rebuild.
 * The write happens only when the stored position did not move, so a commit that folded first keeps its rows.
 *
 * `read` is the ledger of the stream that the caller already read. With no `read`, the backfill queries the ledger.
 * It first compares the stored position with the tail of the stream, so a stream that holds no new row is not queried.
 */
export async function backfillDesignUnits(
  eventStore: EventStore, streamId: string, bundles?: Pick<RunBundleStore, 'resolve'>, read?: LedgerRows,
): Promise<void> {
  await backfillStream(eventStore, streamId, bundles ?? eventStore.bundleStore, new Set(), read);
}

/** Reads the fold position of one stream. A position with `complete: false` names the reason that the store lacks some units. */
export function readDesignUnitFold(eventStore: EventStore, streamId: string): DesignUnitFoldPosition | undefined {
  return eventStore.readDesignUnitFoldPosition(streamId);
}

/** One stream whose unit store is not complete: the reason, and the capsule version of the first row that the fold did not read. */
export interface DesignUnitIncompleteStream {
  readonly streamId: string;
  readonly reason: string;
  readonly capsuleVersion?: number;
}

/** Each of `features` whose fold position says that its store is not complete, in the given order. */
export function incompleteDesignUnitStreams(eventStore: EventStore, features: Iterable<string>): DesignUnitIncompleteStream[] {
  const incomplete: DesignUnitIncompleteStream[] = [];
  for (const streamId of new Set(features)) {
    const position = eventStore.readDesignUnitFoldPosition(streamId);
    if (position === undefined || position.complete) continue;
    incomplete.push({ streamId, reason: position.reason ?? 'The fold did not read a prepared row.',
      ...(position.capsuleVersion === undefined ? {} : { capsuleVersion: position.capsuleVersion }) });
  }
  return incomplete;
}

/** Each other workflow that a `supersedes` value of the bundle of `feature` names. */
export function supersededFeaturesOfBundle(feature: string, bundle: PreparedBundleV1): string[] {
  const built = designUnitsOfBundle(feature, bundle);
  const targets = (built?.supersedes ?? []).flatMap(entry => entry.references)
    .map(reference => parseUnitReference(reference)?.feature)
    .filter((target): target is string => target !== undefined && target !== feature);
  return [...new Set(targets)];
}

/** True when an error says that custody does not hold the bytes of a ledger row, or holds corrupt bytes. */
function isCustodyError(error: unknown): boolean {
  return error instanceof CustodyCorruptError || error instanceof ContentAddressedStoreError;
}
/**
 * Backfills the stream and each other workflow that a `supersedes` value of the plan names, before prepare reads their rows.
 * Missing or corrupt custody of an older row marks only the stream of that row incomplete, and the next stream is still folded.
 */
export async function backfillDesignUnitsOf(
  eventStore: EventStore, features: Iterable<string>, bundles?: Pick<RunBundleStore, 'resolve'>,
): Promise<void> {
  for (const feature of new Set(features)) await backfillDesignUnits(eventStore, feature, bundles);
}

/**
 * Backfills the stream of a prepare and each earlier workflow that a `supersedes` value of its bundle names.
 * The commit fold then starts from the rows that a rebuild gives, not from an empty store.
 * `read` is the ledger of the stream that the compilation read. The commit pins that tail, so the backfill does not read the stream again.
 * Missing or corrupt custody of an older row marks the stream of that row incomplete, as at settle.
 */
export async function backfillPreparedStreams(
  eventStore: EventStore, feature: string, bundle: PreparedBundleV1, bundles?: Pick<RunBundleStore, 'resolve'>, read?: LedgerRows,
): Promise<void> {
  await backfillDesignUnits(eventStore, feature, bundles, read);
  await backfillDesignUnitsOf(eventStore, supersededFeaturesOfBundle(feature, bundle), bundles);
}

/** One result of a unit and the ledger row that set it. */
export interface DesignUnitResultEntry {
  readonly result: DesignUnitResultV1;
  readonly timestamp: string;
  readonly trigger: { readonly streamId: string; readonly sequence: number; readonly eventType: string };
}
/** One related row of a unit: a ledger row in its history that did not change its state. */
export interface DesignUnitRelatedEntry {
  readonly reference: string;
  readonly timestamp: string;
  readonly trigger: { readonly streamId: string; readonly sequence: number; readonly eventType: string };
}

/** The units, links, states, results and related rows of one stream, each parsed with its contract schema. */
export interface DesignUnitStore {
  readonly units: readonly DesignUnitV1[];
  readonly links: readonly DesignUnitLinkV1[];
  readonly states: readonly DesignUnitStateV1[];
  readonly results: readonly DesignUnitResultEntry[];
  readonly related: readonly DesignUnitRelatedEntry[];
}

/** Parses stored rows into the contract shapes. A row that the contract refuses throws. */
export function decodeDesignUnitRows(streamId: string, rows: DesignUnitRowSet): DesignUnitStore {
  return {
    units: rows.units.map(row => DesignUnitV1Schema.parse(JSON.parse(row.unit))),
    links: rows.links.map(link => DesignUnitLinkV1Schema.parse(link)),
    states: rows.states.map(state => DesignUnitStateV1Schema.parse({
      reference: state.reference, state: state.state, timestamp: state.timestamp,
      trigger: { streamId, sequence: state.sequence, eventType: state.eventType },
    })),
    results: rows.results.map(row => ({
      result: DesignUnitResultV1Schema.parse(JSON.parse(row.result)), timestamp: row.timestamp,
      trigger: { streamId, sequence: row.sequence, eventType: row.eventType },
    })),
    related: rows.related.map(row => ({ reference: row.reference, timestamp: row.timestamp,
      trigger: { streamId, sequence: row.sequence, eventType: row.eventType } })),
  };
}

/**
 * The store of one stream with its fold position.
 * A position with `complete: false` says that the rows lack the units of a prepared row. `undefined` says that the store never folded the stream.
 */
export interface DesignUnitStoreRead extends DesignUnitStore {
  readonly fold: DesignUnitFoldPosition | undefined;
}

/** Reads the store of one stream in the contract shapes, with its fold position. */
export function readDesignUnitStore(eventStore: EventStore, streamId: string): DesignUnitStoreRead {
  return { ...decodeDesignUnitRows(streamId, eventStore.readDesignUnits(streamId)), fold: eventStore.readDesignUnitFoldPosition(streamId) };
}

/** One unit, each state that a ledger row set for it in the order of time, and the fold position of its stream. */
export interface DesignUnitRecord {
  readonly unit: DesignUnitV1;
  readonly states: readonly DesignUnitStateV1[];
  readonly fold: DesignUnitFoldPosition | undefined;
}

/**
 * Reads the unit that `reference` names, or `undefined` when the store holds no such unit.
 * A reference with no version names the newest design version, so the query sees only the new version of a revised unit.
 * The states include each `superseded` state that a later workflow wrote in its own rows.
 * When the fold of the stream is not complete, `undefined` does not prove that the unit is absent. `readDesignUnitFold` gives the reason.
 */
export function readDesignUnit(eventStore: EventStore, reference: string): DesignUnitRecord | undefined {
  const parts = parseUnitReference(reference);
  if (parts === undefined) return undefined;
  const rows = eventStore.readDesignUnits(parts.feature);
  const exact = resolveUnitReference(() => rows, reference);
  const row = rows.units.find(unit => unit.reference === exact);
  if (exact === undefined || row === undefined) return undefined;
  const states = eventStore.readDesignUnitStatesOf(exact).map(state => DesignUnitStateV1Schema.parse({
    reference: state.reference, state: state.state, timestamp: state.timestamp,
    trigger: { streamId: state.streamId, sequence: state.sequence, eventType: state.eventType },
  }));
  return { unit: DesignUnitV1Schema.parse(JSON.parse(row.unit)), states, fold: eventStore.readDesignUnitFoldPosition(parts.feature) };
}

/** The approved design record of one design version, as the bundle store holds it: its repository path and its text. */
interface PreparedDesignRecord {
  readonly reference: string;
  readonly text: string;
}

/**
 * Reads the design record that the newest prepared row of one design version pinned, or `undefined` when no such row exists.
 * Missing or corrupt custody throws, as in a rebuild.
 */
export async function readPreparedDesignRecord(
  eventStore: EventStore, feature: string, designVersion: number, bundles?: Pick<RunBundleStore, 'resolve'>,
): Promise<PreparedDesignRecord | undefined> {
  const custody = bundles ?? eventStore.bundleStore;
  const rows = await eventStore.query(feature);
  for (const row of [...rows].reverse()) {
    if (row.type !== PREPARED_TYPE) continue;
    const record = WorkflowPreparedData.safeParse(row.data);
    if (!record.success || record.data.compilerVersion !== PREPARE_COMPILER_VERSION) continue;
    if (designVersionNumber(record.data.designVersion) !== designVersion) continue;
    const bundle = await capsuleOfRecord(record.data, custody);
    const pinned = bundle?.designRecord;
    if (pinned === undefined || designVersionNumber(bundle?.capsule.identity.designVersion ?? '') !== designVersion) continue;
    return { reference: pinned.reference, text: pinned.text };
  }
  return undefined;
}
