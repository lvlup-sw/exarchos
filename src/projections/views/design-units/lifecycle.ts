/**
 * The one reader of the lifecycle table of a design unit in the Strategos contract.
 * Remit keeps no copy of the table and no rule of its own for a state.
 * The fold gives the facts of one unit at one ledger row, and this module gives the next state from the table.
 * The evaluator of the stage guarantees runs each guard.
 */
import { DESIGN_UNIT_LIFECYCLE } from '@lvlup-sw/strategos-contracts';
import { evaluatePredicate, type FactValue } from '../../../workflow/stages/evaluate.js';

/** The facts of one unit at one ledger row, by the fact names of the table. A fact that is absent admits no transition. */
export type UnitFacts = Readonly<Record<string, FactValue>>;

/** The states that the lifecycle table marks as terminal. */
const TERMINAL_STATES: ReadonlySet<string> = new Set(DESIGN_UNIT_LIFECYCLE.states.filter(entry => entry.terminal).map(entry => entry.state));

/** The states that the lifecycle table marks as initial. */
const INITIAL_STATES: ReadonlySet<string> = new Set(DESIGN_UNIT_LIFECYCLE.states.filter(entry => entry.initial).map(entry => entry.state));

/** True when `state` is an initial state of the unit lifecycle: the state of a unit that a pinned capsule holds. */
export function isInitialState(state: string | undefined): boolean {
  return state !== undefined && INITIAL_STATES.has(state);
}

/** The first initial state of the table. */
export function initialUnitState(): string | undefined {
  return DESIGN_UNIT_LIFECYCLE.states.find(entry => entry.initial)?.state;
}

/** True when `state` is a terminal state of the unit lifecycle. A unit in a terminal state takes no other state. */
export function isTerminalState(state: string | undefined): boolean {
  return state !== undefined && TERMINAL_STATES.has(state);
}

/** The states that the lifecycle table lists and does not mark as terminal. */
const LIVE_STATES: ReadonlySet<string> = new Set(DESIGN_UNIT_LIFECYCLE.states.filter(entry => !entry.terminal).map(entry => entry.state));

/** True when `state` is a live state of the unit lifecycle: a state of the table that is not terminal. */
export function isLiveState(state: string | undefined): boolean {
  return state !== undefined && LIVE_STATES.has(state);
}

/**
 * The next state of a unit, or `undefined` when the table gives no transition.
 * `state` is the state of the unit before the row, or `undefined` when the unit has no state.
 * The result is the target of the first transition with that source state and that trigger whose guard holds for `facts`.
 */
export function nextUnitState(state: string | undefined, eventType: string, facts: UnitFacts): string | undefined {
  return DESIGN_UNIT_LIFECYCLE.transitions.find(transition => transition.from === state
    && transition.trigger.eventType === eventType && evaluatePredicate(transition.guard, facts) === 'true')?.to;
}

/**
 * True when the table admits `state` for the trigger `eventType` and `facts`, from any state before.
 * A transition to `state` with that trigger and a guard that holds for `facts` must exist.
 */
export function admitsUnitState(state: string, eventType: string, facts: UnitFacts): boolean {
  return DESIGN_UNIT_LIFECYCLE.transitions.some(transition => transition.to === state
    && transition.trigger.eventType === eventType && evaluatePredicate(transition.guard, facts) === 'true');
}

/** The position of `state` in the state list of the table. The fold writes the new state rows of one row in this order. */
export function stateOrder(state: string): number {
  return DESIGN_UNIT_LIFECYCLE.states.findIndex(entry => entry.state === state);
}
