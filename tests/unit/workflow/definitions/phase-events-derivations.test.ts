// Each surface that carries phase event facts is a projection of `PHASE_EVENT_CONTRACTS`.
// This suite reads each surface back and compares it to the contract, for every phase, in both directions.
//
// A change to the authored expectations must update the independent expected phase map below.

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

  /** Team and shepherd events remain readable in history and no phase expects them. */
  it('PhaseExpectedEvents_RetainsOnlyDelegateProgress', () => {
    expect(PHASE_EXPECTED_EVENTS).toEqual({ delegate: ['task.progressed'] });
  });

  it('EventDescriptions_NameExactlyTheExpectedTypes', () => {
    const expected = new Set(Object.values(PHASE_EXPECTED_EVENTS).flat());
    expect(new Set(Object.keys(EVENT_DESCRIPTIONS))).toEqual(expected);
    for (const [type, description] of Object.entries(EVENT_DESCRIPTIONS)) {
      expect(description, type).toMatch(new RegExp(`^Emit ${type.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')} via exarchos_event — `));
    }
  });
});
