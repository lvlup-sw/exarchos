/**
 * A small world of design unit rows for the lifecycle tests: an earlier workflow and a later workflow.
 * Each step calls the real fold of prepare or of settle, with the cross-stream callbacks that the store gives.
 * The earlier workflow has a requirement `R`, the tasks `T1` and `T2` that implement it, and a decision `C` that applies to it.
 */
import type { DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { isTerminalState } from '../../../src/projections/views/design-units/lifecycle.js';
import { foldSettledUnits, type SettledBatch } from '../../../src/projections/views/design-units/settled.js';
import { foldPreparedUnits, resolveUnitReference, stateInOwnStream } from '../../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS, type DesignUnitRowSet } from '../../../src/storage/sqlite/design-unit-rows.js';

/** The feature of the earlier workflow. */
export const OLD = 'old';

/** The feature of the later workflow, whose decision supersedes the units of the earlier workflow. */
export const LATER = 'new';

/** The rows of the two workflows, the last ledger sequence, and the newest design version of the earlier workflow. */
export interface UnitWorld {
  readonly old: DesignUnitRowSet;
  readonly later: DesignUnitRowSet;
  readonly sequence: number;
  readonly version: number;
}

/** The world before any row. */
export const START: UnitWorld = { old: EMPTY_DESIGN_UNIT_ROWS, later: EMPTY_DESIGN_UNIT_ROWS, sequence: 0, version: 0 };

/** The reference of the unit `id` of the earlier workflow at design version `version`. */
export function oldRef(id: string, version = 1): string {
  return `${OLD}#${id}@${version}`;
}

/** A text digest in the contract form. A changed text gives a changed digest. */
function digest(text: string): string {
  return `sha256:${Buffer.from(text).toString('hex').padStart(64, '0').slice(-64)}`;
}

/** The common fields of a unit of `feature` at `version`, with a text that changes with each version. */
function base(feature: string, id: string, version: number) {
  const text = `${id} at ${version}`;
  return { reference: `${feature}#${id}@${version}`, feature, id, designVersion: version, title: id, text, digest: digest(text) };
}

/** The time of the ledger row `sequence`. A later row has a later time. */
function timeAt(sequence: number): string {
  return `2026-12-04T00:${String(sequence).padStart(2, '0')}:00.000Z`;
}

/** The ledger row `sequence` with the event type `type`. */
function rowAt(sequence: number, type: string) {
  return { sequence, type, timestamp: timeAt(sequence) };
}

/** The terminal state of `reference` in `rows`, or `undefined`. */
function terminalIn(rows: DesignUnitRowSet, reference: string): string | undefined {
  return rows.states.find(state => state.reference === reference && isTerminalState(state.state))?.state;
}

/** A prepare of the next design version of the earlier workflow. Each unit text changes. */
export function pin(world: UnitWorld): UnitWorld {
  const version = world.version + 1;
  const sequence = world.sequence + 1;
  const units: DesignUnitV1[] = [
    { kind: 'requirement', ...base(OLD, 'R', version) },
    { kind: 'task', ...base(OLD, 'T1', version), touches: ['src/t1.ts'] },
    { kind: 'task', ...base(OLD, 'T2', version), touches: ['src/t2.ts'] },
    { kind: 'decision', ...base(OLD, 'C', version), status: 'approved', question: 'C?', default: 'The default.', appliesTo: [oldRef('R', version)], round: 1 },
  ];
  const links = [
    { kind: 'implements' as const, from: oldRef('T1', version), to: oldRef('R', version) },
    { kind: 'implements' as const, from: oldRef('T2', version), to: oldRef('R', version) },
    { kind: 'appliesTo' as const, from: oldRef('C', version), to: oldRef('R', version) },
  ];
  const old = foldPreparedUnits(world.old, rowAt(sequence, 'workflow.prepared'), { designVersion: version, units, links },
    undefined, reference => terminalIn(world.later, reference) !== undefined);
  return { ...world, old, sequence, version };
}

/** A settlement of the newest design version of the earlier workflow that accepts and leaves unresolved these task ids. */
export function settle(world: UnitWorld, accepted: readonly string[], unresolved: readonly string[] = []): UnitWorld {
  const sequence = world.sequence + 1;
  const batch: SettledBatch = { operationId: `op-${sequence}`, batchId: `batch-${sequence}`, designVersion: world.version,
    accepted: new Set(accepted), unresolved: new Set(unresolved), claims: new Map(), verification: new Map() };
  const old = foldSettledUnits(world.old, batch, rowAt(sequence, 'execution.settled'), [], new Map(),
    reference => terminalIn(world.later, reference));
  return { ...world, old, sequence };
}

/** The prepare of the later workflow. Its decision supersedes the newest version of each unit of the earlier workflow. */
export function supersede(world: UnitWorld): UnitWorld {
  const sequence = world.sequence + 1;
  const trigger = rowAt(sequence, 'workflow.prepared');
  const units: DesignUnitV1[] = [{ kind: 'decision', ...base(LATER, 'D', 1), status: 'approved', question: 'D?', default: 'The new rule.', appliesTo: [], round: 1 }];
  const later = foldPreparedUnits(world.later, trigger,
    { designVersion: 1, units, links: [], supersedes: [{ from: `${LATER}#D@1`, references: ['R', 'T1', 'T2', 'C'].map(id => `${OLD}#${id}`) }] },
    reference => resolveUnitReference(() => world.old, reference, trigger.timestamp), reference => terminalIn(world.old, reference) !== undefined,
    reference => stateInOwnStream(() => world.old, reference, trigger.timestamp));
  return { ...world, later, sequence };
}

/** Each state row of `reference` in both workflows, in the order of the ledger rows. */
export function statesOf(world: UnitWorld, reference: string): { readonly state: string; readonly eventType: string }[] {
  return [...world.old.states, ...world.later.states].filter(state => state.reference === reference)
    .sort((a, b) => a.sequence - b.sequence);
}

/** The key of one transition: the state before or `-` for none, the state after, and the event type of the trigger. */
export function transitionKey(from: string | undefined, to: string, eventType: string): string {
  return `${from ?? '-'} -> ${to} on ${eventType}`;
}

/** Each transition of `reference` in both workflows, as transition keys. */
export function transitionsOf(world: UnitWorld, reference: string): string[] {
  return statesOf(world, reference).map((state, index, all) => transitionKey(all[index - 1]?.state, state.state, state.eventType));
}
