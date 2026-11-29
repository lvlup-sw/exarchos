// Each surface that carries phase event facts is a projection of `PHASE_EVENT_CONTRACTS`.
// This suite reads each surface back and compares it to the contract, for every phase, in both directions.
//
// The projection checks compare the gate tables to their contract.
// They are consistency checks, not an oracle. The independent authority is `BEFORE_THE_CONTRACT`.
// That hand-written golden is the one assertion here that can disagree with the contract on its own.
//
// @oracle-sources: ../../../../src/workflow/definitions/phase-events.ts, the hand-written golden of the six gate rows as they stood on main before the contract (BEFORE_THE_CONTRACT in this file)

import { describe, it, expect } from 'vitest';
import { PHASE_EVENT_CONTRACTS } from '../../../../src/workflow/definitions/phase-events.js';
import {
  EVENT_DESCRIPTIONS,
  PHASE_EXPECTED_EVENTS,
} from '../../../../src/verbs/gates/check-event-emissions.js';

function expectedTypes(phase: string): readonly string[] {
  return (PHASE_EVENT_CONTRACTS[phase]?.expects ?? []).map((row) => row.type);
}

describe('the gate table projects the contract', () => {
  /** The keys keep contract order and are not sorted, because the gate table is a projection of the contract. */
  it('PhaseExpectedEvents_EveryPhase_EqualsTheContractInOrder', () => {
    const expectingPhases = Object.entries(PHASE_EVENT_CONTRACTS)
      .filter(([, contract]) => contract.expects.length > 0)
      .map(([phase]) => phase);
    expect(expectingPhases.length).toBeGreaterThan(0);
    expect(Object.keys(PHASE_EXPECTED_EVENTS)).toEqual(expectingPhases);
    for (const phase of expectingPhases) {
      expect(PHASE_EXPECTED_EVENTS[phase], phase).toEqual(expectedTypes(phase));
    }
  });

  /**
   * `BEFORE_THE_CONTRACT` holds the six gate rows from before the contract, and no other phase has a gate row.
   * A row must change only by a deliberate edit here, in the same commit as the contract change, and never by drift in the derivation.
   * The `merge-pending` row left with the merge substate, because settle observes each harness landing by ancestry.
   * The delegation rows omit `task.assigned`, because the runtime appends it in `prepare` and `prepare_delegation`.
   * Those phases disclose it in `runtimeEmits`.
   */
  it('PhaseExpectedEvents_RowsThatPredateTheContract_AreUnchanged', () => {
    const BEFORE_THE_CONTRACT: Readonly<Record<string, readonly string[]>> = {
      delegate: [
        'team.spawned',
        'team.task.planned',
        'team.teammate.dispatched',
        'team.disbanded',
        'task.progressed',
      ],
      'overhaul-delegate': [
        'team.spawned',
        'team.task.planned',
        'team.teammate.dispatched',
        'team.disbanded',
      ],
      review: ['team.spawned', 'team.task.planned', 'team.teammate.dispatched', 'team.disbanded'],
      'overhaul-review': [
        'team.spawned',
        'team.task.planned',
        'team.teammate.dispatched',
        'team.disbanded',
      ],
      synthesize: ['team.spawned', 'team.disbanded', 'shepherd.iteration'],
      'overhaul-update-docs': ['team.spawned', 'team.disbanded'],
    };
    for (const [phase, row] of Object.entries(BEFORE_THE_CONTRACT)) {
      expect(PHASE_EXPECTED_EVENTS[phase], phase).toEqual(row);
    }
    expect(Object.keys(PHASE_EXPECTED_EVENTS).filter((p) => BEFORE_THE_CONTRACT[p] === undefined)).toEqual([]);
  });

  it('EventDescriptions_NameExactlyTheExpectedTypes', () => {
    const expected = new Set(Object.values(PHASE_EXPECTED_EVENTS).flat());
    expect(new Set(Object.keys(EVENT_DESCRIPTIONS))).toEqual(expected);
    for (const [type, description] of Object.entries(EVENT_DESCRIPTIONS)) {
      expect(description, type).toMatch(new RegExp(`^Emit ${type.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')} via exarchos_event — `));
    }
  });
});
