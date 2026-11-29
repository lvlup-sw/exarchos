import { describe, expect, it } from 'vitest';
import { BUILT_IN_WORKFLOW_TYPES, builtInDefinition } from '../../../../src/workflow/definitions/built-in.js';
import { compileDecideDefinition } from '../../../../src/workflow/decide/edges.js';

describe('the live registry reads the built-in definitions', () => {
  it('RegistrySource_TheRoster_IsTheDefinitionRoster', () => {
    expect(BUILT_IN_WORKFLOW_TYPES).toEqual(['feature', 'debug', 'refactor', 'oneshot', 'discovery']);
    for (const type of BUILT_IN_WORKFLOW_TYPES) {
      expect(compileDecideDefinition(type, builtInDefinition(type)).workflowType).toBe(type);
    }
  });

  it('RegistrySource_EachInitialPhase_IsTheEntryStep', () => {
    for (const type of BUILT_IN_WORKFLOW_TYPES) {
      const authored = builtInDefinition(type);
      const compiled = compileDecideDefinition(type, authored);
      expect(compiled.entryStepId).toBe(authored.entryStepId);
      expect(compiled.steps.find((step) => step.stepId === authored.entryStepId)?.isFinal).toBe(false);
    }
  });
});
