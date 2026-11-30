import { describe, it, expect } from 'vitest';
import { EVENT_EMISSION_REGISTRY, type EventType } from '../../../../src/events/schemas.js';
import {
  EVENT_DESCRIPTIONS,
  PHASE_EXPECTED_EVENTS,
} from '../../../../src/verbs/gates/check-event-emissions.js';
import {
  PHASE_EVENT_CONTRACTS,
  assertPhaseEventContracts,
} from '../../../../src/workflow/definitions/phase-events.js';

describe('PHASE_EXPECTED_EVENTS', () => {
  it('PhaseExpectedEvents_RetiredTeamAndShepherdTypes_DoNotProduceHints', () => {
    expect(PHASE_EXPECTED_EVENTS['delegate']).toEqual(['task.progressed']);
    expect(PHASE_EXPECTED_EVENTS['review']).toBeUndefined();
    expect(PHASE_EXPECTED_EVENTS['synthesize']).toBeUndefined();
    expect(EVENT_DESCRIPTIONS['team.spawned']).toBeUndefined();
    expect(EVENT_DESCRIPTIONS['shepherd.iteration']).toBeUndefined();
  });

  /** Both tables project the phase event contract, so they cannot drift. The gate suite pins this to state what the gate relies on. */
  it('EventDescriptions_AreTotalOverTheExpectedTypes', () => {
    const expected = new Set(Object.values(PHASE_EXPECTED_EVENTS).flat());
    expect(expected.size).toBeGreaterThan(0);
    expect([...expected].filter((type) => EVENT_DESCRIPTIONS[type] === undefined)).toEqual([]);
    expect(Object.keys(EVENT_DESCRIPTIONS).filter((type) => !expected.has(type))).toEqual([]);
  });

  it('CheckEventEmissions_DelegatePhase_IncludesTaskProgressed', () => {
    const delegateEvents = PHASE_EXPECTED_EVENTS['delegate'];
    expect(delegateEvents).toBeDefined();
    expect(delegateEvents).toContain('task.progressed');
  });

  it('PhaseExpectedEvents_AllEntries_OnlyModelEmitted', () => {
    for (const [phase, eventTypes] of Object.entries(PHASE_EXPECTED_EVENTS)) {
      for (const eventType of eventTypes) {
        expect(
          EVENT_EMISSION_REGISTRY[eventType],
          `Event '${eventType}' in phase '${phase}' should be model-emitted`,
        ).toBe('model');
      }
    }
  });

  /**
   * A phase that expects an `auto` event must throw at contract load.
   * The test calls the real `assertPhaseEventContracts` on a seeded row that expects `gate.executed`.
   */
  it('PhaseExpectedEvents_AutoEventListed_IsRefusedWhereTheContractLoads', () => {
    expect(EVENT_EMISSION_REGISTRY['gate.executed']).toBe('auto');
    expect(() =>
      assertPhaseEventContracts({
        review: {
          expects: [
            { type: 'task.progressed', when: 'seeded' },
            { type: 'gate.executed', when: 'seeded' },
          ],
          runtimeEmits: [],
        },
      }),
    ).toThrow(/expects 'gate\.executed', whose emission source is 'auto'/);
    expect(() => assertPhaseEventContracts(PHASE_EVENT_CONTRACTS)).not.toThrow();
  });

  it('CheckEventEmissions_DelegatePhase_IncludesTaskProgressed', () => {
    const delegateEvents = PHASE_EXPECTED_EVENTS['delegate'];
    expect(delegateEvents).toBeDefined();
    expect(delegateEvents).toContain('task.progressed');
  });

  it('PhaseExpectedEvents_AllEntries_OnlyModelEmitted', () => {
    for (const [phase, eventTypes] of Object.entries(PHASE_EXPECTED_EVENTS)) {
      for (const eventType of eventTypes) {
        expect(
          EVENT_EMISSION_REGISTRY[eventType],
          `Event '${eventType}' in phase '${phase}' should be model-emitted`,
        ).toBe('model');
      }
    }
  });

  /**
   * Runs a local copy of a model-only check on a phase set that lists `gate.executed`, an `auto` event.
   * The copy must throw for that set and must pass for `PHASE_EXPECTED_EVENTS`.
   */
  it('PhaseExpectedEvents_AutoEventListed_ThrowsAtModuleLoad', () => {
    expect(EVENT_EMISSION_REGISTRY['gate.executed']).toBe('auto');

    const assertModelOnly = (
      phaseSets: Readonly<Record<string, readonly EventType[]>>,
    ): void => {
      for (const [, eventTypes] of Object.entries(phaseSets)) {
        for (const eventType of eventTypes) {
          if (EVENT_EMISSION_REGISTRY[eventType] !== 'model') {
            throw new Error(
              `PHASE_EXPECTED_EVENTS contains non-model event '${eventType}' ` +
                `(source: ${EVENT_EMISSION_REGISTRY[eventType]})`,
            );
          }
        }
      }
    };

    const offendingPhaseSets: Readonly<Record<string, readonly EventType[]>> = {
      review: ['task.progressed', 'gate.executed'],
    };

    expect(() => assertModelOnly(offendingPhaseSets)).toThrow(
      /non-model event 'gate\.executed'.*source: auto/,
    );

    expect(() => assertModelOnly(PHASE_EXPECTED_EVENTS)).not.toThrow();
  });
});
