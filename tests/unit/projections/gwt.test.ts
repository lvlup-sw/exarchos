/**
 * Tests for the given-when-then harness for projection reducers.
 * `given(events).when(reducer).then(state)` folds the events and compares the result with the expected state.
 */

import { describe, it, expect } from 'vitest';
import { given } from '../../../src/projections/gwt.js';
import { workflowStateReducer } from '../../../src/projections/workflow-state/reducer.js';
import { assertReducerImmutable } from '../../../src/projections/testing.js';
import type { WorkflowEvent } from '../../../src/events/schemas.js';
import type { WorkflowStateView } from '../../../src/projections/views/workflow-state-projection.js';

/** Minimal WorkflowEvent factory — mirrors reducer.test.ts's `makeEvent`. */
function makeEvent<T extends Record<string, unknown>>(
  type: string,
  data: T,
  sequence: number,
): WorkflowEvent {
  return {
    streamId: 'wf-test',
    sequence,
    timestamp: '2026-04-24T00:00:00.000Z',
    type,
    schemaVersion: '1.0',
    data,
  } as WorkflowEvent;
}

describe('given-when-then harness (T044, DR-10)', () => {
  /** The expected state comes from a manual fold of the same reducer. A wrong expectation must throw. */
  it('GivenWhenThen_Helper_ReducesFixturesCorrectly', () => {
    const eventA: WorkflowEvent = makeEvent(
      'task.assigned',
      { taskId: '001', title: 'T001' },
      1,
    );
    const eventB: WorkflowEvent = makeEvent(
      'task.completed',
      { taskId: '001' },
      2,
    );

    const expected: WorkflowStateView = workflowStateReducer.apply(
      workflowStateReducer.apply(workflowStateReducer.initial, eventA),
      eventB,
    );

    expect(() =>
      given<WorkflowStateView, WorkflowEvent>([eventA, eventB])
        .when(workflowStateReducer)
        .then(expected),
    ).not.toThrow();

    const wrong: WorkflowStateView = {
      ...expected,
      phase: 'unexpected-phase',
    };
    expect(() =>
      given<WorkflowStateView, WorkflowEvent>([eventA])
        .when(workflowStateReducer)
        .then(wrong),
    ).toThrow();
  });

  /**
   * A fold must not mutate the initial state or an intermediate state.
   * So the same events must also pass `assertReducerImmutable`.
   */
  it('GivenWhenThen_HelperPreservesImmutability', () => {
    const events: readonly WorkflowEvent[] = [
      makeEvent('task.assigned', { taskId: '001', title: 'T001' }, 1),
      makeEvent('task.completed', { taskId: '001' }, 2),
    ];

    const reducer = workflowStateReducer;

    const expected = events.reduce(
      (state, event) => reducer.apply(state, event),
      reducer.initial,
    );

    expect(() =>
      given<WorkflowStateView, WorkflowEvent>(events).when(reducer).then(expected),
    ).not.toThrow();

    expect(() => assertReducerImmutable(reducer, events)).not.toThrow();
  });

  it('GivenWhenThen_ThenSatisfies_AllowsPredicateAssertion', () => {
    const events: readonly WorkflowEvent[] = [
      makeEvent('task.assigned', { taskId: '001', title: 'T001' }, 1),
    ];

    expect(() =>
      given<WorkflowStateView, WorkflowEvent>(events)
        .when(workflowStateReducer)
        .thenSatisfies((state) => state.tasks.length === 1),
    ).not.toThrow();

    expect(() =>
      given<WorkflowStateView, WorkflowEvent>(events)
        .when(workflowStateReducer)
        .thenSatisfies((state) => state.tasks.length === 99),
    ).toThrow();
  });
});
