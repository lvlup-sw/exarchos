import { describe, it, expect } from 'vitest';
import { getHSMDefinition } from '../../src/workflow/state-machine.js';
import { findActionInRegistry } from '../../src/registry.js';

describe('Feature workflow topology', () => {
  it('FeatureHSM_NoDanglingIdeateTopology_PostCollapse', () => {
    const hsm = getHSMDefinition('feature');
    expect(hsm.states['ideate']).toBeUndefined();
    for (const t of hsm.transitions) {
      expect(t.from).not.toBe('ideate');
      expect(t.to).not.toBe('ideate');
    }
  });
});

/**
 * `annotations.safety` in the registry is the one source for the safety class of an action. Code
 * that branches on a safety class must read it through `findActionInRegistry`, and must not copy
 * the enum. These tests pin that lookup for sample actions.
 */
describe('D.8 — annotations.safety is queryable from registry (DIM-1 SoT)', () => {
  it('SafetyConsumerContract_ReadOnlyInspect_ResolvesToReadOnly', () => {
    const action = findActionInRegistry('exarchos_view', 'inspect');
    expect(action).toBeDefined();
    expect(action?.annotations.safety).toBe('read-only');
  });

  /** `feedback` changes the local event store and no remote system. */
  it('SafetyConsumerContract_FeedbackAction_ResolvesToLocalMutation', () => {
    const action = findActionInRegistry('exarchos_workflow', 'feedback');
    expect(action).toBeDefined();
    expect(action?.annotations.safety).toBe('local-mutation');
  });

  /**
   * The lookup returns `undefined` for a tool or an action that the registry does not hold. A
   * consumer must check for that result.
   */
  it('SafetyConsumerContract_UnknownToolOrAction_ReturnsUndefined', () => {
    expect(findActionInRegistry('exarchos_workflow', 'not-a-real-action')).toBeUndefined();
    expect(findActionInRegistry('not_a_real_tool', 'get')).toBeUndefined();
  });

  /**
   * The test samples action names on the four visible tools through `findActionInRegistry`. It
   * requires at least one action for each of `read-only` and `local-mutation`. No kept action is
   * `compensable`, because cancel retired. The loop skips a name that a tool does not hold.
   */
  it('SafetyConsumerContract_CurrentlyClassifiedSafetyValues_AllResolveThroughLookup', () => {
    const expectedCoverage: ReadonlyArray<'read-only' | 'local-mutation'> = [
      'read-only',
      'local-mutation',
    ];

    const toolNames = ['exarchos_workflow', 'exarchos_event', 'exarchos_orchestrate', 'exarchos_view'] as const;
    const sampleActions = [
      'feedback', 'describe', 'inspect', 'export', 'prepare', 'settle', 'doctor',
    ] as const;

    const observed = new Set<string>();
    for (const toolName of toolNames) {
      for (const actionName of sampleActions) {
        const action = findActionInRegistry(toolName, actionName);
        if (action) {
          observed.add(action.annotations.safety);
        }
      }
    }
    expect(observed.has('compensable')).toBe(false);

    for (const safety of expectedCoverage) {
      expect(
        observed.has(safety),
        `safety='${safety}' has no representative action reachable through findActionInRegistry — registry-as-SoT contract broken`,
      ).toBe(true);
    }
  });
});
