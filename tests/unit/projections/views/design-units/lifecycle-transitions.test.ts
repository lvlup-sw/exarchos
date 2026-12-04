/**
 * The next state of a unit from the lifecycle table of the Strategos contract, and the fold of a prepared row that asks the table.
 * @oracle-sources: DESIGN_UNIT_LIFECYCLE of @lvlup-sw/strategos-contracts, the fact table of the design, literal units and literal expected states
 */
import { DESIGN_UNIT_LIFECYCLE, type DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { describe, expect, it } from 'vitest';
import { admitsUnitState, isTerminalState, nextUnitState } from '../../../../../src/projections/views/design-units/lifecycle.js';
import { foldPreparedUnits, resolveUnitReference } from '../../../../../src/projections/views/design-units/store.js';
import { EMPTY_DESIGN_UNIT_ROWS } from '../../../../../src/storage/sqlite/design-unit-rows.js';

/** The trigger type of a prepared row. */
const PREPARED = 'workflow.prepared';

/** The facts of one unit at a prepared row. */
function facts(pinned: boolean, textChanged: boolean, namedInSupersedes: boolean) {
  return { 'unit.pinned': pinned, 'unit.textChanged': textChanged, 'unit.namedInSupersedes': namedInSupersedes };
}

/** The facts of one unit at a settlement row. */
function settledFacts(reached: number, count: number, unresolved: number, notSettled: number) {
  return { 'batch.reachedTasks': reached, 'tasks.count': count, 'tasks.unresolved': unresolved, 'tasks.notSettled': notSettled };
}

/** Each combination of the three facts of a prepared row. */
const ALL_FACTS = [false, true].flatMap(pinned => [false, true].flatMap(changed => [false, true].map(named => facts(pinned, changed, named))));

/** The live states of the design: a unit in one of them can become revised or superseded. */
const LIVE = ['approved', 'settled', 'unresolved'];

/** A requirement unit of a feature at a design version. The digest stands for the text. */
function requirement(feature: string, id: string, version: number, text: string): DesignUnitV1 {
  return { kind: 'requirement', reference: `${feature}#${id}@${version}`, feature, id, designVersion: version, title: id, text,
    digest: `sha256:${text.charCodeAt(0).toString(16).padStart(64, '0')}` };
}

describe('the next state of a unit at a prepared row', () => {
  /** A unit with no state that the row pins first is approved. With no pin, it takes no state. */
  it('NoState_PinnedFirst_IsApproved', () => {
    expect(nextUnitState(undefined, PREPARED, facts(true, false, false))).toBe('approved');
    expect(nextUnitState(undefined, PREPARED, facts(false, true, true))).toBeUndefined();
  });

  /** A live unit with changed text is revised. A live unit that a supersedes value names is superseded, also when its text changed. */
  it('LiveState_TextChangedOrNamed_IsRevisedOrSuperseded', () => {
    for (const state of LIVE) {
      expect(nextUnitState(state, PREPARED, facts(false, true, false))).toBe('revised');
      expect(nextUnitState(state, PREPARED, facts(false, false, true))).toBe('superseded');
      expect(nextUnitState(state, PREPARED, facts(false, true, true))).toBe('superseded');
      expect(nextUnitState(state, PREPARED, facts(false, false, false))).toBeUndefined();
    }
  });

  /** Each transition of the table with the prepare trigger occurs for one of the fact combinations. */
  it('EachPrepareTransitionOfTheTable_Occurs', () => {
    const prepare = DESIGN_UNIT_LIFECYCLE.transitions.filter(transition => transition.trigger.eventType === PREPARED);
    expect(prepare.length).toBeGreaterThan(0);
    for (const transition of prepare) {
      const reached = ALL_FACTS.some(unitFacts => nextUnitState(transition.from, PREPARED, unitFacts) === transition.to);
      expect(reached, `${transition.from ?? 'no state'} -> ${transition.to}`).toBe(true);
    }
  });

  /** A fact that is absent admits no transition. */
  it('AbsentFact_GivesNoState', () => {
    expect(nextUnitState(undefined, PREPARED, {})).toBeUndefined();
    expect(nextUnitState('approved', PREPARED, { 'unit.textChanged': true })).toBeUndefined();
    expect(nextUnitState('approved', PREPARED, { 'unit.pinned': false, 'unit.textChanged': false })).toBeUndefined();
  });

  /** A unit in a terminal state takes no state, for each combination of the facts. */
  it('TerminalState_GivesNoState', () => {
    for (const state of ['revised', 'superseded']) {
      expect(isTerminalState(state)).toBe(true);
      for (const unitFacts of ALL_FACTS) expect(nextUnitState(state, PREPARED, unitFacts)).toBeUndefined();
    }
    expect(isTerminalState('approved')).toBe(false);
    expect(isTerminalState(undefined)).toBe(false);
  });

  /** Another trigger type gives no transition of the prepare rows. */
  it('OtherTrigger_GivesNoPrepareTransition', () => {
    expect(nextUnitState(undefined, 'execution.settled', facts(true, false, false))).toBeUndefined();
    expect(nextUnitState('approved', 'execution.settled', facts(false, true, true))).toBeUndefined();
  });
});

describe('the admission of a state by the table', () => {
  /** The table admits settled for a reached unit whose tasks are all settled, from any state before. */
  it('SettledFacts_AdmitSettled_FromAnyStateBefore', () => {
    expect(admitsUnitState('settled', 'execution.settled', settledFacts(1, 2, 0, 0))).toBe(true);
    expect(admitsUnitState('settled', 'execution.settled', settledFacts(0, 2, 0, 0))).toBe(false);
    expect(admitsUnitState('settled', 'execution.settled', settledFacts(1, 0, 0, 0))).toBe(false);
    expect(admitsUnitState('settled', 'execution.settled', settledFacts(1, 2, 0, 1))).toBe(false);
    expect(admitsUnitState('settled', 'execution.settled', settledFacts(1, 2, 1, 1))).toBe(false);
    expect(admitsUnitState('unresolved', 'execution.settled', settledFacts(1, 2, 1, 1))).toBe(true);
  });

  /** Another trigger, a state that no transition reaches, and absent facts admit nothing. */
  it('OtherTriggerOrAbsentFacts_AdmitNothing', () => {
    expect(admitsUnitState('settled', PREPARED, settledFacts(1, 2, 0, 0))).toBe(false);
    expect(admitsUnitState('settled', 'execution.settled', {})).toBe(false);
    expect(admitsUnitState('approved', PREPARED, facts(true, false, false))).toBe(true);
    expect(admitsUnitState('unknown', PREPARED, facts(true, false, false))).toBe(false);
  });
});

describe('the fold of a prepared row', () => {
  /** One prepared row changes the text of a unit and names it in supersedes. The unit gets one row, superseded. */
  it('TextChangedAndNamedInSupersedes_GivesOneSupersededRow', () => {
    const first = foldPreparedUnits(EMPTY_DESIGN_UNIT_ROWS, { sequence: 3, type: PREPARED, timestamp: '2026-12-01T00:00:00.000Z' },
      { designVersion: 1, units: [requirement('old', 'DR-1', 1, 'A'), requirement('old', 'DR-2', 1, 'B')], links: [] });
    const resolve = (reference: string) => resolveUnitReference(() => first, reference, '2026-12-02T00:00:00.000Z');
    const second = foldPreparedUnits(first, { sequence: 8, type: PREPARED, timestamp: '2026-12-02T00:00:00.000Z' },
      { designVersion: 2, units: [requirement('old', 'DR-1', 2, 'C'), requirement('old', 'DR-2', 2, 'D')], links: [],
        supersedes: [{ from: 'old#DR-1@2', references: ['old#DR-1@1'] }] }, resolve);
    expect(second.states.map(state => [state.reference, state.state, state.sequence])).toEqual([
      ['old#DR-1@1', 'approved', 3], ['old#DR-2@1', 'approved', 3],
      ['old#DR-1@2', 'approved', 8], ['old#DR-2@2', 'approved', 8],
      ['old#DR-2@1', 'revised', 8], ['old#DR-1@1', 'superseded', 8],
    ]);
  });
});
