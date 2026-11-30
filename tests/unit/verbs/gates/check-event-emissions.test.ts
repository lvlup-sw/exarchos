import { describe, it, expect } from 'vitest';
import {
  EVENT_DESCRIPTIONS,
  PHASE_EXPECTED_EVENTS,
} from '../../../../src/verbs/gates/check-event-emissions.js';
import { assertPhaseEventContracts } from '../../../../src/workflow/definitions/phase-events.js';

describe('phase-event expectation projections', () => {
  it('RetiredModelEvents_ProduceNoHints', () => {
    expect(PHASE_EXPECTED_EVENTS).toEqual({});
    expect(EVENT_DESCRIPTIONS).toEqual({});
  });

  it.each([
    ['task.progressed', 'which is retired'],
    ['gate.executed', "whose emission source is 'auto'"],
  ] as const)('PhaseExpectation_Rejects_%s', (type, source) => {
    expect(() =>
      assertPhaseEventContracts({
        review: { expects: [{ type, when: 'seeded' }], runtimeEmits: [] },
      }),
    ).toThrow(`expects '${type}', ${source}`);
  });
});
