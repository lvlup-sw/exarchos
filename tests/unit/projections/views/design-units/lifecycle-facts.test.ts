/**
 * The facts that the folds of prepare and of settle derive, against the facts of the lifecycle table.
 * Each fact that a guard reads is a fact that a fold derives, and the folds derive no fact that the table does not declare.
 * The test records the facts of each call that the folds make to the table reader.
 * @oracle-sources: DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts, the facts that the real folds pass to the table reader
 */
import { DESIGN_UNIT_LIFECYCLE } from '@lvlup-sw/strategos-contracts';
import { describe, expect, it, vi } from 'vitest';
import type * as Lifecycle from '../../../../../src/projections/views/design-units/lifecycle.js';
import type { ReadonlyActionPredicate } from '../../../../../src/workflow/stages/evaluate.js';
import { pin, settle, START, supersede, type UnitWorld } from '../../../../helpers/design-units/unit-world.js';

/** The fact names of each call to the table reader, by the trigger type of the call. */
const derived = vi.hoisted(() => new Map<string, Set<string>>());

vi.mock('../../../../../src/projections/views/design-units/lifecycle.js', async (importOriginal) => {
  const real = await importOriginal<typeof Lifecycle>();
  return {
    ...real,
    nextUnitState: (state: string | undefined, eventType: string, facts: Lifecycle.UnitFacts) => {
      const names = derived.get(eventType) ?? new Set<string>();
      for (const name of Object.keys(facts)) names.add(name);
      derived.set(eventType, names);
      return real.nextUnitState(state, eventType, facts);
    },
  };
});

/** The fact names that `predicate` reads. It throws on a predicate kind that reads no declared fact. */
function factsOf(predicate: ReadonlyActionPredicate): string[] {
  switch (predicate.kind) {
    case 'property-comparison': return [predicate.property.name];
    case 'all':
    case 'any': return predicate.predicates.flatMap(factsOf);
    case 'not': return factsOf(predicate.predicate);
    case 'true':
    case 'false': return [];
    default: throw new Error(`A guard of the lifecycle table has the predicate kind ${predicate.kind}.`);
  }
}

/** The fact names that the guards of the table read, by trigger type. */
function guardFacts(): Map<string, Set<string>> {
  const byTrigger = new Map<string, Set<string>>();
  for (const transition of DESIGN_UNIT_LIFECYCLE.transitions) {
    const names = byTrigger.get(transition.trigger.eventType) ?? new Set<string>();
    for (const name of factsOf(transition.guard)) names.add(name);
    byTrigger.set(transition.trigger.eventType, names);
  }
  return byTrigger;
}

/** Steps that make each fold derive its facts: prepare, settle with and without a finding, a revision and a supersedes. */
function runFolds(): UnitWorld {
  const steps: ((world: UnitWorld) => UnitWorld)[] = [
    pin, world => settle(world, ['T1'], ['T2']), world => settle(world, ['T1', 'T2']), pin, world => settle(world, [], ['T1']), supersede,
  ];
  return steps.reduce((world, step) => step(world), START);
}

describe('the facts of the folds and the facts of the lifecycle table', () => {
  /** The folds of prepare and of settle each ask the table, so the comparison below has a denominator. */
  it('Folds_AskTheTableForEachTrigger', () => {
    derived.clear();
    runFolds();
    expect([...derived.keys()].sort()).toEqual([...guardFacts().keys()].sort());
  });

  /** Each fact that a guard of a trigger reads is a fact that the fold of that trigger derives. */
  it('EachGuardFact_IsDerivedByTheFoldOfItsTrigger', () => {
    derived.clear();
    runFolds();
    for (const [eventType, names] of guardFacts()) {
      expect(names.size, eventType).toBeGreaterThan(0);
      expect([...names].filter(name => !derived.get(eventType)?.has(name)).sort(), eventType).toEqual([]);
    }
  });

  /** The folds derive no fact that the table does not declare, and each fact that a guard reads has its declared scalar kind. */
  it('Folds_DeriveOnlyDeclaredFacts', () => {
    derived.clear();
    runFolds();
    const declared = new Map(DESIGN_UNIT_LIFECYCLE.facts.map(fact => [fact.name, fact.scalarKind]));
    const all = new Set([...derived.values()].flatMap(names => [...names]));
    expect(all.size).toBeGreaterThan(0);
    expect([...all].filter(name => !declared.has(name)).sort()).toEqual([]);
    const kinds = DESIGN_UNIT_LIFECYCLE.transitions.flatMap(transition => comparisonsOf(transition.guard));
    expect(kinds.filter(([name, kind]) => declared.get(name) !== kind)).toEqual([]);
  });
});

/** The fact name and scalar kind of each comparison in `predicate`. */
function comparisonsOf(predicate: ReadonlyActionPredicate): [string, string][] {
  switch (predicate.kind) {
    case 'property-comparison': return [[predicate.property.name, predicate.property.scalarKind]];
    case 'all':
    case 'any': return predicate.predicates.flatMap(comparisonsOf);
    case 'not': return comparisonsOf(predicate.predicate);
    default: return [];
  }
}
