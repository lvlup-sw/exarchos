/**
 * The design unit store is a fold of the ledger and the bundle store.
 * Each `workflow.prepared` row adds the units of its bundle. A new unit gets the state `approved`, with that row as its trigger.
 * A unit that a later row pins again takes the new content and keeps its state.
 * Prepare runs the same fold step in the commit that pins the capsule, so a rebuild gives the same rows.
 */
import {
  DesignUnitLinkV1Schema,
  DesignUnitStateV1Schema,
  DesignUnitV1Schema,
  type DesignUnitLinkV1,
  type DesignUnitStateV1,
  type DesignUnitV1,
} from '@lvlup-sw/strategos-contracts';
import { PREPARE_COMPILER_VERSION } from '../../../contract/capsule/compiler-version.js';
import type { PreparedBundleV1 } from '../../../contract/capsule/prepared-bundle.js';
import { canonicalJson } from '../../../contract/request-context.js';
import type { RunBundleStore } from '../../../events/bundle/run-bundle-store.js';
import { WorkflowPreparedData } from '../../../events/schemas.js';
import type { EventStore } from '../../../events/store.js';
import {
  EMPTY_DESIGN_UNIT_ROWS,
  type CommittedRow,
  type DesignUnitFold,
  type DesignUnitRow,
  type DesignUnitRowSet,
} from '../../../storage/sqlite/design-unit-rows.js';
import { capsuleOfRecord } from '../../../workflow/capsule/prepared-custody.js';
import { designUnitsOfBundle, type PreparedDesignUnits } from './units.js';

/** The ledger row that pins a capsule. It is the one row that this fold reads. */
const PREPARED_TYPE = 'workflow.prepared';

/** The state of a unit that a pinned capsule holds. */
const APPROVED = 'approved';

/** The stored row of one unit. */
function unitRow(unit: DesignUnitV1): DesignUnitRow {
  return { reference: unit.reference, kind: unit.kind, unitId: unit.id, designVersion: unit.designVersion,
    title: unit.title, digest: unit.digest, unit: canonicalJson(unit) };
}

/** One fold step: the rows after the prepared row `trigger` pinned the units `built`. */
export function foldPreparedUnits(current: DesignUnitRowSet, trigger: CommittedRow, built: PreparedDesignUnits): DesignUnitRowSet {
  const rows = built.units.map(unitRow);
  const pinned = new Map(rows.map(row => [row.reference, row]));
  const known = new Set(current.units.map(row => row.reference));
  const added = rows.filter(row => !known.has(row.reference));
  return {
    units: [...current.units.map(row => pinned.get(row.reference) ?? row), ...added],
    links: [...current.links.filter(link => !pinned.has(link.from)), ...built.links.map(({ kind, from, to }) => ({ kind, from, to }))],
    states: [...current.states, ...added.map(row => ({
      reference: row.reference, state: APPROVED, sequence: trigger.sequence, eventType: trigger.type, timestamp: trigger.timestamp,
    }))],
  };
}

/**
 * The fold step of a prepare commit, or `undefined` for a bundle with no units.
 * The units are built before the transaction, so a unit that the contract refuses fails the prepare before custody.
 */
export function preparedUnitFold(feature: string, bundle: PreparedBundleV1): DesignUnitFold | undefined {
  const built = designUnitsOfBundle(feature, bundle);
  if (built === undefined) return undefined;
  return (current, committed) => {
    const trigger = [...committed].reverse().find(row => row.type === PREPARED_TYPE);
    if (trigger === undefined) throw new Error('A design unit fold needs the prepared row of its commit.');
    return foldPreparedUnits(current, trigger, built);
  };
}

/**
 * The rows of one stream, folded from its ledger rows and the bundle store.
 * A prepared row of another compiler holds no units. Missing or corrupt custody throws, because a rebuild never drops a pinned unit.
 */
export async function designUnitRowsFromLedger(
  feature: string,
  rows: readonly { readonly sequence: number; readonly type: string; readonly timestamp: string; readonly data?: unknown }[],
  bundles: Pick<RunBundleStore, 'resolve'>,
): Promise<DesignUnitRowSet> {
  let folded = EMPTY_DESIGN_UNIT_ROWS;
  for (const row of rows) {
    if (row.type !== PREPARED_TYPE) continue;
    const record = WorkflowPreparedData.safeParse(row.data);
    if (!record.success || record.data.compilerVersion !== PREPARE_COMPILER_VERSION) continue;
    const bundle = await capsuleOfRecord(record.data, bundles);
    const built = bundle === undefined ? undefined : designUnitsOfBundle(feature, bundle);
    if (built !== undefined) folded = foldPreparedUnits(folded, row, built);
  }
  return folded;
}

/** Rebuilds the store of one stream from the ledger and the bundle store, and returns the new rows. */
export async function rebuildDesignUnits(eventStore: EventStore, streamId: string, bundles?: Pick<RunBundleStore, 'resolve'>): Promise<DesignUnitRowSet> {
  const rows = await designUnitRowsFromLedger(streamId, await eventStore.query(streamId), bundles ?? eventStore.bundleStore);
  eventStore.replaceDesignUnits(streamId, rows);
  return rows;
}

/** The units, links and states of one stream, each parsed with its contract schema. */
export interface DesignUnitStore {
  readonly units: readonly DesignUnitV1[];
  readonly links: readonly DesignUnitLinkV1[];
  readonly states: readonly DesignUnitStateV1[];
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
  };
}

/** Reads the store of one stream in the contract shapes. */
export function readDesignUnitStore(eventStore: EventStore, streamId: string): DesignUnitStore {
  return decodeDesignUnitRows(streamId, eventStore.readDesignUnits(streamId));
}
