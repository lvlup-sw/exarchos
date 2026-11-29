/** The live measurement of the delegation intent: two Exarchos calls on the normal path, and a recovery that is another settle. */
import { describe, expect, it } from 'vitest';
import { measureLiveCallShape } from '../../tools/audit/core/call-shape/measure.js';

/** Measures the delegation intent from the authored calls. */
function delegation() {
  const measured = measureLiveCallShape();
  expect(measured.errors).toEqual([]);
  const intent = measured.census.intents.find((entry) => entry.id === 'delegation');
  if (intent === undefined) throw new Error('No delegation intent');
  return intent;
}

describe('the delegation call shape', () => {
  /** A stayed phase move is recovered with one more settle on the same capsule, and with no phase verb. */
  it('CallShape_APhaseNotMoved_IsRecoveredWithAnotherSettle', () => {
    const intent = delegation();
    const fallback = intent.exceptions.find((entry) => entry.id === 'phase-not-moved');
    expect(fallback?.counts.exarchos).toEqual({ fixed: 3, perTask: 0, perPr: 0, formula: '3', atUnit: 3 });
    expect(fallback?.through).toBeNull();
    expect(intent.normal.calls.filter((entry) => entry.role === 'work').map((entry) => entry.call)).toEqual([
      'exarchos_orchestrate.prepare',
      'exarchos_orchestrate.settle',
    ]);
    expect(fallback?.extraCalls.map((entry) => entry.call)).toEqual(['exarchos_orchestrate.settle']);
  });

  /** The normal path is prepare then settle at any task count. */
  it('CallShape_TheNormalPath_IsTwoCallsWithNoPerTaskCall', () => {
    expect(delegation().normal.counts.exarchos).toEqual({ fixed: 2, perTask: 0, perPr: 0, formula: '2', atUnit: 2 });
  });

  /** The landing of each head is a harness call, and a correction adds one settle and no Exarchos call for each task. */
  it('CallShape_TheLandingAndTheCorrection_AddNoPerTaskExarchosCall', () => {
    const intent = delegation();
    expect(intent.normal.calls.filter((entry) => entry.call === 'native:Bash').map((entry) => entry.per)).toEqual(['perTask']);
    const corrective = intent.exceptions.find((entry) => entry.id === 'corrective-capsule');
    expect(corrective?.counts.exarchos).toEqual({ fixed: 3, perTask: 0, perPr: 0, formula: '3', atUnit: 3 });
    expect(corrective?.extraCalls.filter((entry) => entry.call.startsWith('exarchos_')).map((entry) => entry.call)).toEqual([
      'exarchos_orchestrate.settle',
    ]);
  });
});
