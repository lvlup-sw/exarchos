/** The live measurement of the feature workflow: two Exarchos calls on the normal path, and a recovery that is another settle. */
import { describe, expect, it } from 'vitest';
import { measureLiveCallShape } from '../../tools/audit/core/call-shape/measure.js';

/** Measures the feature workflow from the authored calls. */
function feature() {
  const measured = measureLiveCallShape();
  expect(measured.errors).toEqual([]);
  const workflow = measured.census.workflows.find((entry) => entry.id === 'feature');
  if (workflow === undefined) throw new Error('No feature workflow');
  return workflow;
}

describe('the feature call shape', () => {
  /** A stayed phase move is recovered with one more settle on the same capsule, and with no phase verb. */
  it('CallShape_APhaseNotMoved_IsRecoveredWithAnotherSettle', () => {
    const workflow = feature();
    const fallback = workflow.exceptions.find((entry) => entry.id === 'phase-not-moved');
    expect(fallback?.counts.exarchos).toEqual({ fixed: 3, perTask: 0, perPr: 0, formula: '3', atUnit: 3 });
    expect(fallback?.through).toBeNull();
    expect(workflow.normal.calls.filter((entry) => entry.role === 'work').map((entry) => entry.call)).toEqual([
      'exarchos_orchestrate.prepare',
      'exarchos_orchestrate.settle',
    ]);
    expect(fallback?.extraCalls.map((entry) => entry.call)).toEqual(['exarchos_orchestrate.settle']);
  });

  /** The normal path is prepare then settle at any task count. */
  it('CallShape_TheNormalPath_IsTwoCallsWithNoPerTaskCall', () => {
    expect(feature().normal.counts.exarchos).toEqual({ fixed: 2, perTask: 0, perPr: 0, formula: '2', atUnit: 2 });
  });

  /** The landing of each head is a harness call, and a correction adds one settle and no Exarchos call for each task. */
  it('CallShape_TheLandingAndTheCorrection_AddNoPerTaskExarchosCall', () => {
    const workflow = feature();
    expect(workflow.normal.calls.filter((entry) => entry.call === 'native:Bash').map((entry) => entry.per)).toEqual(['perTask']);
    const corrective = workflow.exceptions.find((entry) => entry.id === 'corrective-capsule');
    expect(corrective?.counts.exarchos).toEqual({ fixed: 3, perTask: 0, perPr: 0, formula: '3', atUnit: 3 });
    expect(corrective?.extraCalls.filter((entry) => entry.call.startsWith('exarchos_')).map((entry) => entry.call)).toEqual([
      'exarchos_orchestrate.settle',
    ]);
  });
});
