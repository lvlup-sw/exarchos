/**
 * The guards of the lifecycle table under the evaluator of the stage guarantees of Remit.
 * For each state before, each trigger and each assignment of the declared facts, at most one transition holds.
 * No guard is unresolved when each declared fact is present.
 * @oracle-sources: DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts, ../../../../../src/workflow/stages/evaluate.ts
 */
import { DESIGN_UNIT_LIFECYCLE } from '@lvlup-sw/strategos-contracts';
import { describe, expect, it } from 'vitest';
import { evaluatePredicate, type FactValue } from '../../../../../src/workflow/stages/evaluate.js';

/** The values that the test gives to a fact of each scalar kind. */
const VALUES: Readonly<Record<string, readonly FactValue[]>> = { boolean: [false, true], integer: [0, 1, 2] };

/** Each assignment of the declared facts: each boolean, and each integer from 0 to 2. */
function assignments(): Record<string, FactValue>[] {
  return DESIGN_UNIT_LIFECYCLE.facts.reduce<Record<string, FactValue>[]>((all, fact) => {
    const values = VALUES[fact.scalarKind];
    if (values === undefined) throw new Error(`The fact ${fact.name} has the scalar kind ${fact.scalarKind}, which the test does not cover.`);
    return all.flatMap(assignment => values.map(value => ({ ...assignment, [fact.name]: value })));
  }, [{}]);
}

/** Each state before: no state, and each state of the table. */
const BEFORE: readonly (string | undefined)[] = [undefined, ...DESIGN_UNIT_LIFECYCLE.states.map(entry => entry.state)];

/** Each trigger event type of the table. */
const TRIGGERS = [...new Set(DESIGN_UNIT_LIFECYCLE.transitions.map(transition => transition.trigger.eventType))];

describe('the guards of the lifecycle table', () => {
  /** The cases cover each declared fact, so the checks below have a denominator. */
  it('Assignments_CoverEachDeclaredFact', () => {
    const kinds = DESIGN_UNIT_LIFECYCLE.facts.map(fact => fact.scalarKind);
    const expected = kinds.reduce((count, kind) => count * (VALUES[kind]?.length ?? 0), 1);
    expect(DESIGN_UNIT_LIFECYCLE.facts.length).toBeGreaterThan(0);
    expect(assignments()).toHaveLength(expected);
    expect(expected).toBeGreaterThan(1);
    expect(TRIGGERS.length).toBeGreaterThan(0);
  });

  /** For each state before, each trigger and each assignment, at most one transition of the table holds. */
  it('EachStateTriggerAndAssignment_AdmitsAtMostOneTransition', () => {
    const ambiguous: string[] = [];
    let cases = 0;
    for (const facts of assignments()) {
      for (const from of BEFORE) {
        for (const eventType of TRIGGERS) {
          cases += 1;
          const holding = DESIGN_UNIT_LIFECYCLE.transitions.filter(transition => transition.from === from
            && transition.trigger.eventType === eventType && evaluatePredicate(transition.guard, facts) === 'true');
          if (holding.length > 1) ambiguous.push(`${from ?? '-'} on ${eventType} with ${JSON.stringify(facts)}: ${holding.map(t => t.to).join(', ')}`);
        }
      }
    }
    expect(cases).toBe(assignments().length * BEFORE.length * TRIGGERS.length);
    expect(ambiguous.slice(0, 5)).toEqual([]);
  });

  /** When each declared fact is present, the evaluator resolves each guard to true or false. */
  it('EachGuard_IsResolvedWhenEachDeclaredFactIsPresent', () => {
    const unresolved = new Set<string>();
    for (const facts of assignments()) {
      for (const transition of DESIGN_UNIT_LIFECYCLE.transitions) {
        if (evaluatePredicate(transition.guard, facts) === 'unresolved') unresolved.add(`${transition.from ?? '-'} -> ${transition.to}`);
      }
    }
    expect([...unresolved].sort()).toEqual([]);
  });
});
