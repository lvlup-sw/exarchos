/**
 * The design unit fold against the lifecycle table of the Strategos contract.
 * The test runs each short sequence of prepare, settle, revision and supersedes steps over two workflows.
 * Each state change of the fold must be a row of the table, and the steps must reach each row of the table.
 * @oracle-sources: DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts, literal units and literal batches
 */
import { DESIGN_UNIT_LIFECYCLE, type DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { describe, expect, it } from 'vitest';
import { foldSettledUnits, settledUnitFold, type SettledBatch } from '../../../../../src/projections/views/design-units/settled.js';
import { foldPreparedUnits, resolveUnitReference, terminalStateOf } from '../../../../../src/projections/views/design-units/store.js';
import {
  EMPTY_DESIGN_UNIT_ROWS,
  type DesignUnitRowSet,
  type DesignUnitStateOfStream,
} from '../../../../../src/storage/sqlite/design-unit-rows.js';

/** The earlier workflow, whose units the steps prepare, settle and revise. */
const OLD = 'old';

/** The later workflow, whose one plan supersedes the units of the earlier workflow. */
const LATER = 'new';

/** The rows of the two workflows after some steps, and the clock and ledger sequences of the steps. */
interface World {
  readonly rows: Readonly<Record<string, DesignUnitRowSet>>;
  readonly clock: number;
  readonly sequence: Readonly<Record<string, number>>;
  readonly version: number;
  readonly superseding: boolean;
}

/** One step of a sequence: its name and the world after it, or `undefined` when the step does not apply. */
type Step = (world: World) => World | undefined;

/** A text digest in the contract form. The text decides the digest, so a changed text gives a changed digest. */
function digest(text: string): string {
  return `sha256:${Buffer.from(text).toString('hex').padStart(64, '0').slice(-64)}`;
}

/** The common fields of a unit of `feature` at `version`, with a text that changes with each version. */
function base(feature: string, id: string, version: number) {
  const text = `${id} at ${version}`;
  return { reference: `${feature}#${id}@${version}`, feature, id, designVersion: version, title: id, text, digest: digest(text) };
}

/** The time of a step. The clock gives a later time to each step. */
function timeAt(clock: number): string {
  return `2026-12-01T00:${String(clock).padStart(2, '0')}:00.000Z`;
}

/** Each state row of `reference` in both workflows, in the order of time and then in the order of the fold. */
function statesIn(world: World, reference: string): DesignUnitStateOfStream[] {
  return Object.entries(world.rows).flatMap(([streamId, rows]) => rows.states.map(state => ({ ...state, streamId })))
    .filter(state => state.reference === reference)
    .sort((a, b) => (a.timestamp < b.timestamp ? -1 : a.timestamp > b.timestamp ? 1 : 0));
}

/** The terminal test of a fold step of `feature` at `asOf`, from the rows of the other workflow. */
function terminalOf(world: World, feature: string, asOf: string): (reference: string) => boolean {
  return reference => terminalStateOf(ref => statesIn(world, ref), reference, { asOf, except: feature }) !== undefined;
}

/** The terminal state of a unit in the other workflow at `asOf`, for a settle fold step of `feature`. */
function terminalStateIn(world: World, feature: string, asOf: string): (reference: string) => string | undefined {
  return reference => terminalStateOf(ref => statesIn(world, ref), reference, { asOf, except: feature })?.state;
}

/** The world with the new rows of `feature` after one step at the next time. */
function advance(world: World, feature: string, rows: DesignUnitRowSet, change: Partial<World> = {}): World {
  return { ...world, ...change, rows: { ...world.rows, [feature]: rows }, clock: world.clock + 1,
    sequence: { ...world.sequence, [feature]: (world.sequence[feature] ?? 0) + 1 } };
}

/** The ledger row of a step of `feature` with the event type `type`. */
function triggerOf(world: World, feature: string, type: string) {
  return { sequence: (world.sequence[feature] ?? 0) + 1, type, timestamp: timeAt(world.clock + 1) };
}

/** A prepare of the next design version of the earlier workflow. Each unit text changes, so each earlier live unit becomes revised. */
const prepareOld: Step = (world) => {
  const version = world.version + 1;
  const units: DesignUnitV1[] = [
    { kind: 'requirement', ...base(OLD, 'R', version) },
    { kind: 'task', ...base(OLD, 'T', version), touches: ['src/t.ts'] },
    { kind: 'decision', ...base(OLD, 'C', version), status: 'approved', question: 'C?', default: 'The default.', appliesTo: [`${OLD}#R@${version}`], round: 1 },
  ];
  const links = [
    { kind: 'implements' as const, from: `${OLD}#T@${version}`, to: `${OLD}#R@${version}` },
    { kind: 'appliesTo' as const, from: `${OLD}#C@${version}`, to: `${OLD}#R@${version}` },
  ];
  const trigger = triggerOf(world, OLD, 'workflow.prepared');
  const rows = foldPreparedUnits(world.rows[OLD] ?? EMPTY_DESIGN_UNIT_ROWS, trigger, { designVersion: version, units, links },
    undefined, terminalOf(world, OLD, trigger.timestamp));
  return advance(world, OLD, rows, { version });
};

/** A settlement of the earlier workflow that accepts or leaves unresolved its task `T` at a design version. */
function settleOld(outcome: 'accept' | 'unresolve', at: 'first' | 'newest'): Step {
  return (world) => {
    if (world.version === 0) return undefined;
    const trigger = triggerOf(world, OLD, 'execution.settled');
    const batch: SettledBatch = { operationId: `op-${trigger.sequence}`, batchId: `batch-${trigger.sequence}`,
      designVersion: at === 'first' ? 1 : world.version, accepted: new Set(outcome === 'accept' ? ['T'] : []),
      unresolved: new Set(outcome === 'unresolve' ? ['T'] : []), claims: new Map(), verification: new Map() };
    const rows = foldSettledUnits(world.rows[OLD] ?? EMPTY_DESIGN_UNIT_ROWS, batch, trigger, [], new Map(),
      terminalStateIn(world, OLD, trigger.timestamp));
    return advance(world, OLD, rows);
  };
}

/** The prepare of the later workflow. Its decision supersedes the newest version of each unit of the earlier workflow. */
const supersedeOld: Step = (world) => {
  if (world.version === 0 || world.superseding) return undefined;
  const trigger = triggerOf(world, LATER, 'workflow.prepared');
  const earlier = world.rows[OLD] ?? EMPTY_DESIGN_UNIT_ROWS;
  const units: DesignUnitV1[] = [{ kind: 'decision', ...base(LATER, 'D', 1), status: 'approved', question: 'D?', default: 'The new rule.', appliesTo: [], round: 1 }];
  const rows = foldPreparedUnits(world.rows[LATER] ?? EMPTY_DESIGN_UNIT_ROWS, trigger,
    { designVersion: 1, units, links: [], supersedes: [{ from: `${LATER}#D@1`, references: [`${OLD}#R`, `${OLD}#T`, `${OLD}#C`] }] },
    reference => resolveUnitReference(() => earlier, reference, trigger.timestamp), terminalOf(world, LATER, trigger.timestamp));
  return advance(world, LATER, rows, { superseding: true });
};

/** Each step that a sequence can take. */
const STEPS: readonly Step[] = [
  prepareOld, settleOld('accept', 'newest'), settleOld('unresolve', 'newest'),
  settleOld('accept', 'first'), settleOld('unresolve', 'first'), supersedeOld,
];

/** The key of one transition: the state before or `-` for none, the state after, and the event type of the trigger. */
function keyOf(from: string | undefined, to: string, eventType: string): string {
  return `${from ?? '-'} -> ${to} on ${eventType}`;
}

/** The key of each row of the lifecycle table of the contract. */
const TABLE = new Set(DESIGN_UNIT_LIFECYCLE.transitions.map(row => keyOf(row.from, row.to, row.trigger.eventType)));

/** Each transition of the fold in `world`: each state row of a unit with the state of that unit before it. */
function transitionsOf(world: World): string[] {
  const references = new Set(Object.values(world.rows).flatMap(rows => rows.states.map(state => state.reference)));
  return [...references].flatMap(reference => statesIn(world, reference)
    .map((state, index, all) => keyOf(all[index - 1]?.state, state.state, state.eventType)));
}

/** Each world that the steps reach from the start in at most `depth` steps, after the first prepare of the earlier workflow. */
function worldsTo(depth: number): World[] {
  const start = prepareOld({ rows: {}, clock: 0, sequence: {}, version: 0, superseding: false });
  if (start === undefined) throw new Error('The first prepare always applies.');
  const worlds: World[] = [start];
  let frontier: World[] = [start];
  for (let level = 0; level < depth; level += 1) {
    frontier = frontier.flatMap(world => STEPS.map(step => step(world)).filter((next): next is World => next !== undefined));
    worlds.push(...frontier);
  }
  return worlds;
}

describe('the design unit fold and the lifecycle table of the contract', () => {
  /** The table names at least one row for each trigger that changes a state, so the coverage check below has a denominator. */
  it('Table_HoldsRowsForPrepareAndSettle', () => {
    const triggers = new Set(DESIGN_UNIT_LIFECYCLE.transitions.map(row => row.trigger.eventType));
    expect(triggers).toEqual(new Set(['workflow.prepared', 'execution.settled']));
    expect(TABLE.size).toBe(DESIGN_UNIT_LIFECYCLE.transitions.length);
  });

  /** Each state change of the fold, in each sequence of up to five steps, is a row of the table. */
  it('EachFoldTransition_IsARowOfTheTable', () => {
    const outside = new Set<string>();
    for (const world of worldsTo(4)) for (const key of transitionsOf(world)) if (!TABLE.has(key)) outside.add(key);
    expect([...outside].sort()).toEqual([]);
  });

  /** The sequences reach each row of the table, so no row of the table is without a fold step that makes it. */
  it('TheSteps_ReachEachRowOfTheTable', () => {
    const reached = new Set(worldsTo(4).flatMap(transitionsOf));
    expect([...TABLE].filter(key => !reached.has(key)).sort()).toEqual([]);
  });

  /** A settlement after a later workflow superseded the task writes no state for it, because `superseded` is terminal. */
  it('SettleAfterSupersedes_WritesNoStateForTheSupersededTask', () => {
    const steps = [supersedeOld, settleOld('accept', 'newest')];
    const world = steps.reduce<World | undefined>((current, step) => (current === undefined ? undefined : step(current)), worldsTo(0)[0]);
    expect(world === undefined ? [] : statesIn(world, `${OLD}#T@1`).map(state => state.state)).toEqual(['approved', 'superseded']);
  });

  /** A settlement of an earlier design version writes no state for a unit that a later version revised. */
  it('SettleOfARevisedVersion_WritesNoStateForTheRevisedTask', () => {
    const steps = [prepareOld, settleOld('unresolve', 'first')];
    const world = steps.reduce<World | undefined>((current, step) => (current === undefined ? undefined : step(current)), worldsTo(0)[0]);
    expect(world === undefined ? [] : statesIn(world, `${OLD}#T@1`).map(state => state.state)).toEqual(['approved', 'revised']);
  });

  /** The fold step of a settle commit takes the terminal test of the other workflows at the time of its settlement row. */
  it('SettleCommitFold_ReadsTheTerminalTestAtTheTimeOfItsRow', () => {
    const prepared = worldsTo(0)[0]?.rows[OLD] ?? EMPTY_DESIGN_UNIT_ROWS;
    const data = { operationId: 'op-9' };
    const bundle = { capsule: { designVersion: 'design-v1', batchId: 'batch-9' }, outcome: 'settled', acceptedTasks: ['T'],
      claims: [{ taskId: 'T', evidence: [] }] };
    const row = { sequence: 9, type: 'execution.settled', timestamp: timeAt(9), data };
    const asked: string[][] = [];
    const rows = settledUnitFold(bundle, [], (reference, asOf) => {
      asked.push([reference, asOf]);
      return reference === `${OLD}#T@1` ? 'superseded' : undefined;
    })(prepared, [row]);
    expect(rows.states.filter(state => state.eventType === 'execution.settled').map(state => state.reference)).toEqual([]);
    expect(asked).toContainEqual([`${OLD}#T@1`, timeAt(9)]);
  });
});
