/**
 * The folds of prepare and of settle take each unit state from the lifecycle table of the contract.
 * The test replaces the table of the contract module with a changed table and keeps each other export real.
 * A false guard removes its transition from the rows, and a changed integer bound moves the states with it.
 * A fold that held a rule of its own for a state fails this test.
 * @oracle-sources: DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts, changed copies of that table, literal steps
 */
import type * as Contracts from '@lvlup-sw/strategos-contracts';
import { DesignUnitLifecycleV1Schema, type ActionPredicateV1, type DesignUnitLifecycleV1 } from '@lvlup-sw/strategos-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  oldRef, pin, settle, START, statesOf, supersede, transitionKey, transitionsOf, type UnitWorld,
} from '../../../../helpers/design-units/unit-world.js';

/** The table that the mocked contract module gives. With no table, the module gives the real table. */
const holder = vi.hoisted(() => ({ table: undefined as DesignUnitLifecycleV1 | undefined }));

vi.mock('@lvlup-sw/strategos-contracts', async (importOriginal) => {
  const real = await importOriginal<typeof Contracts>();
  return {
    ...real,
    get DESIGN_UNIT_LIFECYCLE() {
      return holder.table ?? real.DESIGN_UNIT_LIFECYCLE;
    },
  };
});

/** The real table of the contract, read past the mock. */
const REAL = (await vi.importActual<typeof Contracts>('@lvlup-sw/strategos-contracts')).DESIGN_UNIT_LIFECYCLE;

/** The units whose transitions the test reads: a task, its requirement and the decision that applies to the requirement. */
const TARGETS = [oldRef('T1'), oldRef('R'), oldRef('C')];

/** A mutable copy of the real table. */
function copyOfTable(): DesignUnitLifecycleV1 {
  return DesignUnitLifecycleV1Schema.parse(JSON.parse(JSON.stringify(REAL)));
}

/** The steps that bring the targets to `from`, before the step that takes the transition. */
function setupFor(from: string | undefined): UnitWorld {
  switch (from) {
    case undefined: return START;
    case 'approved': return pin(START);
    case 'settled': return settle(pin(START), ['T1', 'T2']);
    case 'unresolved': return settle(pin(START), [], ['T1', 'T2']);
    default: throw new Error(`No setup reaches the state ${from}.`);
  }
}

/** The step that takes the targets to `to`. */
function actionFor(to: string): (world: UnitWorld) => UnitWorld {
  switch (to) {
    case 'approved': return pin;
    case 'revised': return pin;
    case 'superseded': return supersede;
    case 'settled': return world => settle(world, ['T1', 'T2']);
    case 'unresolved': return world => settle(world, [], ['T1', 'T2']);
    default: throw new Error(`No step reaches the state ${to}.`);
  }
}

/** The number of state rows of each target in `world`. */
function rowCounts(world: UnitWorld): number[] {
  return TARGETS.map(reference => statesOf(world, reference).length);
}

/** The guard of the transition at `index` of `table`, replaced by `guard`. */
function withGuard(table: DesignUnitLifecycleV1, index: number, guard: ActionPredicateV1): DesignUnitLifecycleV1 {
  return { ...table, transitions: table.transitions.map((transition, at) => (at === index ? { ...transition, guard } : transition)) };
}

/**
 * The table with the integer bound of `fact` changed to `value` in the guard of the transition from `from` to `to`.
 * It throws when the guard has no comparison of that fact, so a change of the contract cannot make the test vacuous.
 */
function withBound(from: string, to: string, fact: string, value: number): DesignUnitLifecycleV1 {
  const table = copyOfTable();
  const index = table.transitions.findIndex(transition => transition.from === from && transition.to === to);
  const guard = table.transitions[index]?.guard;
  if (guard === undefined || guard.kind !== 'all') throw new Error(`The guard of ${from} -> ${to} is not a conjunction.`);
  let changed = 0;
  const predicates = guard.predicates.map((predicate) => {
    if (predicate.kind !== 'property-comparison' || predicate.property.name !== fact || predicate.value.kind !== 'integer') return predicate;
    changed += 1;
    return { ...predicate, value: { ...predicate.value, value: String(value) } };
  });
  if (changed !== 1) throw new Error(`The guard of ${from} -> ${to} has no integer bound of ${fact}.`);
  return withGuard(table, index, { ...guard, predicates });
}

/** The table with the guard of each transition to `settled` on a settlement row replaced by `guard`. */
function withSettledGuards(guard: ActionPredicateV1): DesignUnitLifecycleV1 {
  const table = copyOfTable();
  return { ...table, transitions: table.transitions.map(transition => (transition.to === 'settled' && transition.trigger.eventType === 'execution.settled'
    ? { ...transition, guard } : transition)) };
}

/** The batch ids of the requirement results of `R` in `world`. */
function requirementResults(world: UnitWorld): string[] {
  return world.old.results.filter(row => row.reference === oldRef('R'))
    .map(row => JSON.parse(row.result) as { kind: string; batchId: string })
    .filter(result => result.kind === 'requirement').map(result => result.batchId);
}

afterEach(() => {
  holder.table = undefined;
});

describe('the folds take each unit state from the lifecycle table', () => {
  /** The mock gives the real table when the test sets none, so the cases below start from the contract. */
  it('Mock_GivesTheRealTableByDefault', async () => {
    const contracts = await import('@lvlup-sw/strategos-contracts');
    expect(contracts.DESIGN_UNIT_LIFECYCLE).toBe(REAL);
    holder.table = copyOfTable();
    expect(contracts.DESIGN_UNIT_LIFECYCLE).toBe(holder.table);
  });

  /**
   * For each transition of the table, the steps take it with the real table.
   * With the guard of that transition set to the false predicate, the fold writes no row at that step for any target.
   */
  it('FalseGuard_RemovesItsTransitionFromTheRows', () => {
    expect(REAL.transitions.length).toBeGreaterThan(0);
    for (const [index, transition] of REAL.transitions.entries()) {
      const key = transitionKey(transition.from, transition.to, transition.trigger.eventType);
      const before = setupFor(transition.from);
      const step = actionFor(transition.to);
      const real = step(before);
      for (const reference of TARGETS) expect(transitionsOf(real, reference).at(-1), `${key} for ${reference}`).toBe(key);
      holder.table = withGuard(copyOfTable(), index, { kind: 'false' });
      const changed = step(before);
      holder.table = undefined;
      expect(rowCounts(changed), key).toEqual(rowCounts(before));
      for (const reference of TARGETS) expect(transitionsOf(changed, reference), `${key} for ${reference}`).not.toContain(key);
    }
  });

  /** With a bound of 2 unresolved tasks, a batch that leaves one task unresolved writes no unresolved row for the task or its requirement. */
  it('RaisedUnresolvedBound_LeavesTheUnitsApproved', () => {
    const before = pin(START);
    const real = settle(before, [], ['T1']);
    expect(statesOf(real, oldRef('T1')).map(state => state.state)).toEqual(['approved', 'unresolved']);
    expect(statesOf(real, oldRef('R')).map(state => state.state)).toEqual(['approved', 'unresolved']);
    holder.table = withBound('approved', 'unresolved', 'tasks.unresolved', 2);
    const changed = settle(before, [], ['T1']);
    expect(TARGETS.map(reference => statesOf(changed, reference).map(state => state.state)))
      .toEqual([['approved'], ['approved'], ['approved']]);
  });

  /**
   * With a bound of 0 unresolved tasks, a batch that accepts only `T1` leaves its requirement and decision unresolved.
   * The real table gives them no row, because `T2` is not settled. The task itself still takes the first transition that holds, `settled`.
   */
  it('LoweredUnresolvedBound_MakesTheRequirementUnresolved', () => {
    const before = pin(START);
    const real = settle(before, ['T1']);
    expect(TARGETS.map(reference => statesOf(real, reference).map(state => state.state)))
      .toEqual([['approved', 'settled'], ['approved'], ['approved']]);
    holder.table = withBound('approved', 'unresolved', 'tasks.unresolved', 0);
    const changed = settle(before, ['T1']);
    expect(TARGETS.map(reference => statesOf(changed, reference).map(state => state.state)))
      .toEqual([['approved', 'settled'], ['approved', 'unresolved'], ['approved', 'unresolved']]);
  });

  /**
   * The result of a requirement follows the guard of the settled transitions.
   * With the real table, a batch that accepts both tasks gives `R` a result, and a batch that accepts only `T1` gives none.
   * A false guard removes the result. A true guard gives a result when only `T1` is settled.
   */
  it('ChangedSettledGuard_TheResultOfTheRequirementFollowsTheTable', () => {
    const before = pin(START);
    const all = settle(before, ['T1', 'T2']);
    expect(requirementResults(all)).toEqual([`batch-${all.sequence}`]);
    const one = settle(before, ['T1']);
    expect(requirementResults(one)).toEqual([]);
    expect(REAL.transitions.filter(transition => transition.to === 'settled').length).toBeGreaterThan(0);
    holder.table = withSettledGuards({ kind: 'false' });
    expect(requirementResults(settle(before, ['T1', 'T2']))).toEqual([]);
    holder.table = withSettledGuards({ kind: 'true' });
    const loose = settle(before, ['T1']);
    expect(requirementResults(loose)).toEqual([`batch-${loose.sequence}`]);
  });
});
