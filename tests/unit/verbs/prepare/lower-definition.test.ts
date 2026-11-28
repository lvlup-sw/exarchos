import { describe, it, expect } from 'vitest';
import { WorkflowDefinitionV1Schema } from '@lvlup-sw/strategos-contracts';

import { contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { ExarchosCapsuleAuthorityV1Schema } from '../../../../src/contract/capsule/exarchos-capsule.js';
import { lowerBuiltInDefinition } from '../../../../src/verbs/prepare/pin-definition.js';
import { BUILT_IN_WORKFLOW_TYPES, builtInDefinition } from '../../../../src/workflow/definitions/built-in.js';

const BUILT_INS = BUILT_IN_WORKFLOW_TYPES;

describe('built-in definitions lowered into the kernel', () => {
  it.each(BUILT_INS)('LowerDefinition_%s_SatisfiesThePublishedKernel', (type) => {
    const lowered = lowerBuiltInDefinition(type);
    expect(lowered).toBeDefined();
    expect(WorkflowDefinitionV1Schema.safeParse(lowered?.definition).success).toBe(true);
  });

  it.each(BUILT_INS)('LowerDefinition_%s_PreservesEachAuthoredStep', (type) => {
    expect(lowerBuiltInDefinition(type)?.definition.steps).toEqual(builtInDefinition(type).steps);
  });

  it.each(BUILT_INS)('LowerDefinition_%s_EveryTransitionJoinsTwoSteps', (type) => {
    const definition = lowerBuiltInDefinition(type)?.definition;
    const stepIds = new Set((definition?.steps ?? []).map((step) => step.stepId));
    const transitions = definition?.transitions ?? [];
    expect(transitions.length).toBeGreaterThan(0);
    for (const transition of transitions) {
      expect(stepIds, transition.transitionId).toContain(transition.fromStepId);
      expect(stepIds, transition.transitionId).toContain(transition.toStepId);
    }
  });

  it.each(BUILT_INS)('LowerDefinition_%s_PreservesEachAuthoredTransition', (type) => {
    expect(lowerBuiltInDefinition(type)?.definition.transitions).toEqual(builtInDefinition(type).transitions);
  });

  it('LowerDefinition_Feature_EntersAtItsInitialPhaseAndFlattensImplementation', () => {
    const definition = lowerBuiltInDefinition('feature')?.definition;
    expect(definition?.entryStepId).toBe('plan');
    const stepIds = (definition?.steps ?? []).map((step) => step.stepId);
    expect(stepIds).toContain('delegate');
    expect(stepIds).not.toContain('implementation');
  });

  it('LowerDefinition_TheDigest_IsStableAndMovesWithTheTopology', () => {
    const first = lowerBuiltInDefinition('feature');
    const second = lowerBuiltInDefinition('feature');
    expect(first?.definitionVersion).toMatch(/^[0-9a-f]{64}$/);
    expect(second?.definitionVersion).toBe(first?.definitionVersion);
    if (first === undefined) return;
    const oneTransitionFewer = {
      ...first.definition,
      transitions: first.definition.transitions.slice(1),
    };
    expect(contentDigest(oneTransitionFewer)).not.toBe(first.definitionVersion);
  });

  /**
   * With no catalog registered, the authority still passes the capsule
   * authority schema. A repository with no invariants still gets a capsule
   * that settle can judge.
   */
  it.each(BUILT_INS)('LowerDefinition_%s_CarriesAnAuthorityACapsuleCanSettleAgainst', (type) => {
    const authority = lowerBuiltInDefinition(type)?.definition.authority;
    expect(ExarchosCapsuleAuthorityV1Schema.safeParse(authority).success).toBe(true);
  });

  it('LowerDefinition_ACustomWorkflowType_IsNotLowered', () => {
    expect(lowerBuiltInDefinition('security-audit')).toBeUndefined();
  });
});
