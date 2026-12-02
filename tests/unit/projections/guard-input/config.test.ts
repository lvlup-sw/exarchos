/**
 * These tests check the guard config that a phase transition injects into the guard input.
 * `injectGuardConfig` reads the workflow type, the risk tier and the boundary status of a state, and the handler options.
 * Each case writes its states and its expected fields as literals. The review cases also compare with the REVIEW gate set.
 *
 * @oracle-sources: ../../../../src/workflow/phase-kind.ts, the states and expected fields written in this file
 */

import { describe, expect, it } from 'vitest';

import { type GuardConfigOptions, injectGuardConfig } from '../../../../src/projections/guard-input/config.js';
import { resolveGateSet } from '../../../../src/workflow/phase-kind.js';
import { resolveBoundaryTouching, resolveRiskTier } from '../../../../src/workflow/verification-policy-resolver.js';

/** Returns a new state with the given fields, so that each case changes its own copy. */
function stateOf(fields: Record<string, unknown>): Record<string, unknown> {
  return { featureId: 'guard-config', phase: 'review', ...fields };
}

/** Injects the config into a new copy of the state and returns the copy. */
function inject(fields: Record<string, unknown>, options?: GuardConfigOptions): Record<string, unknown> {
  const state = stateOf(fields);
  injectGuardConfig(state, options);
  return state;
}

/** Returns the review dimensions of the REVIEW gate set for a state, as the gate set gives them. */
function reviewGatesOf(state: Record<string, unknown>): readonly string[] {
  const workflowType = state.workflowType;
  return resolveGateSet('REVIEW', {
    riskTier: resolveRiskTier(state.riskTier),
    boundaryTouching: resolveBoundaryTouching(state.boundaryTouching),
    ...(typeof workflowType === 'string' ? { workflowType } : {}),
  }).flatMap((gate) => (gate.family === 'review' ? [gate.gate] : []));
}

describe('the guard config of a phase transition', () => {
  /**
   * An explicit list of required reviews wins over the gate set of the type and the tier.
   * An empty list wins too, and the other fields of the state stay as they were.
   */
  it('InjectGuardConfig_ExplicitRequiredReviews_WinOverTheGateSet', () => {
    const custom = inject({ workflowType: 'feature', riskTier: 'high' }, { requiredReviews: ['custom-review'] });
    const empty = inject({ workflowType: 'feature', riskTier: 'high' }, { requiredReviews: [] });

    expect(custom._requiredReviews).toEqual(['custom-review']);
    expect(empty._requiredReviews).toEqual([]);
    expect(empty).toStrictEqual({
      featureId: 'guard-config',
      phase: 'review',
      workflowType: 'feature',
      riskTier: 'high',
      _requiredReviews: [],
    });
  });

  /**
   * With no list of required reviews, the config takes the review gates of the type and the tier.
   * No tier adds a review gate, so each tier of a type gets the roster of the type. A call with no options gives the same gates.
   * A type with no review roster, a state with no type and a type that is not a string get no field.
   */
  it('InjectGuardConfig_NoRequiredReviews_TakesTheReviewGatesOfTheTierAndTheType', () => {
    const cases: readonly { readonly fields: Record<string, unknown>; readonly expected: readonly string[] | undefined }[] = [
      { fields: { workflowType: 'feature', riskTier: 'low' }, expected: ['review'] },
      { fields: { workflowType: 'feature', riskTier: 'medium' }, expected: ['review'] },
      { fields: { workflowType: 'feature', riskTier: 'high' }, expected: ['review'] },
      { fields: { workflowType: 'feature', riskTier: 'high', boundaryTouching: true }, expected: ['review'] },
      { fields: { workflowType: 'feature' }, expected: ['review'] },
      { fields: { workflowType: 'oneshot', riskTier: 'high' }, expected: undefined },
      { fields: { workflowType: 'debug', riskTier: 'medium' }, expected: undefined },
      { fields: { riskTier: 'medium' }, expected: undefined },
      { fields: { workflowType: 7, riskTier: 'medium' }, expected: undefined },
    ];

    for (const { fields, expected } of cases) {
      const withEmptyOptions = inject(fields, {});
      const withNoOptions = inject(fields);

      expect(withEmptyOptions._requiredReviews).toEqual(expected);
      expect(withNoOptions).toStrictEqual(withEmptyOptions);
      const gates = reviewGatesOf(stateOf(fields));
      expect(withEmptyOptions._requiredReviews).toEqual(gates.length > 0 ? gates : undefined);
      expect(Object.hasOwn(withEmptyOptions, '_requiredReviews')).toBe(expected !== undefined);
    }
  });

  /**
   * A finite plan-revision cap goes into the config at each tier.
   * An infinite cap and a cap that is not a number give no field.
   */
  it('InjectGuardConfig_AFiniteMaxPlanRevisions_IsInjected', () => {
    const medium = inject({ workflowType: 'feature', riskTier: 'medium' }, { maxPlanRevisions: 3 });
    const noTier = inject({ workflowType: 'debug' }, { maxPlanRevisions: 0 });
    const infinite = inject({ workflowType: 'feature', riskTier: 'medium' }, { maxPlanRevisions: Number.POSITIVE_INFINITY });
    const notANumber = inject({ workflowType: 'feature', riskTier: 'medium' }, { maxPlanRevisions: Number.NaN });

    expect(medium._maxPlanRevisions).toBe(3);
    expect(noTier).toStrictEqual({ featureId: 'guard-config', phase: 'review', workflowType: 'debug', _maxPlanRevisions: 0 });
    expect(Object.hasOwn(infinite, '_maxPlanRevisions')).toBe(false);
    expect(Object.hasOwn(notANumber, '_maxPlanRevisions')).toBe(false);
  });
});
