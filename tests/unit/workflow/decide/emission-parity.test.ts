// @oracle-sources: ../../../../src/workflow/decide/emit.ts, ../__fixtures__/transition-admission-corpus.ts
import { describe, expect, it } from 'vitest';
import { builtInDefinition, type BuiltInWorkflowType } from '../../../../src/workflow/definitions/built-in.js';
import { compileDecideDefinition } from '../../../../src/workflow/decide/edges.js';
import { decide } from '../../../../src/workflow/decide/decide.js';
import { phaseMoveEvents, type TransitionObligationFloor, type TransitionResult } from '../../../../src/workflow/decide/emit.js';
import type { PhaseKind, ResolvedGate, ResolveGateSetCtx } from '../../../../src/workflow/phase-kind.js';

import { transitionAdmissionCorpus } from '../__fixtures__/transition-admission-corpus.js';
import { phaseRowsOf } from '../../../../src/workflow/decide/rows.js';
import { validateEventData } from '../../../../src/events/event-validation.js';

function defOf(type: BuiltInWorkflowType) {
  return compileDecideDefinition(type, builtInDefinition(type));
}

function tierGate(_kind: PhaseKind, ctx: ResolveGateSetCtx): readonly ResolvedGate[] {
  return [{ family: 'review', gate: `tier-${ctx.riskTier}` }];
}

describe('the emission over a definition', () => {
  it('PhaseMoveEvents_AFixCycleAtTheLimit_GivesCircuitOpen', () => {
    const def = defOf('feature');
    const fixCycle = { type: 'fix-cycle', metadata: { compoundStateId: 'implementation' } };
    const stateAt = (count: number): Record<string, unknown> => ({
      phase: 'review',
      reviews: { quality: { status: 'failed' } },
      _events: Array.from({ length: count }, () => fixCycle),
    });
    const resultAt = (count: number): TransitionResult => {
      const outcome = decide(def, stateAt(count));
      if (outcome.kind !== 'admit') throw new Error(`the fix-cycle edge gave '${outcome.kind}'`);
      return phaseMoveEvents(def, stateAt(count), outcome.move, undefined, () => []);
    };
    expect(resultAt(3)).toMatchObject({
      success: false,
      idempotent: false,
      effects: [],
      events: [
        {
          type: 'circuit-open',
          from: 'review',
          to: 'delegate',
          trigger: 'execute-transition',
          metadata: { compoundStateId: 'implementation', compoundId: 'implementation', fixCycleCount: 3, maxFixCycles: 3 },
        },
      ],
      errorCode: 'CIRCUIT_OPEN',
    });
    expect(resultAt(2).events.map((event) => event.type)).toEqual([
      'transition',
      'fix-cycle',
      'phase.exited',
      'phase.entered',
    ]);
  });

  it('PhaseRowsOf_TheAdmittedCorpusMoves_ValidateAgainstTheirEventSchemas', () => {
    let moves = 0;
    let count = 0;
    const eventTypes = new Set<string>();
    for (const fixture of transitionAdmissionCorpus) {
      const definition = defOf(fixture.workflowType);
      const input = { ...fixture.state, phase: fixture.from };
      const outcome = decide(definition, input);
      if (outcome.kind !== 'admit') continue;
      const result = phaseMoveEvents(definition, input, outcome.move, undefined, () => []);
      if (!result.success) continue;
      moves += 1;
      const rows = phaseRowsOf(result.events, 'emission-parity', { guardId: outcome.move.guardId, rows: [] });
      for (const row of rows) {
        expect(() => validateEventData(row.type, row.data), fixture.id).not.toThrow();
        eventTypes.add(row.type);
        count += 1;
      }
    }
    expect(moves).toBe(66);
    expect(count).toBe(207);
    expect([...eventTypes].sort()).toEqual([
      'phase.entered',
      'phase.exited',
      'workflow.cancel',
      'workflow.compound-entry',
      'workflow.compound-exit',
      'workflow.fix-cycle',
      'workflow.plan-revision',
      'workflow.transition',
    ]);
  });

  it('PhaseMoveEvents_ANonEmptyFloor_GivesTheOrderedUnion', () => {
    const def = defOf('feature');
    const state: Record<string, unknown> = {
      phase: 'delegate',
      tasks: [{ id: '001', status: 'complete' }],
      _events: [],
      riskTier: 'low',
      boundaryTouching: false,
    };
    const floor: TransitionObligationFloor = {
      gates: [
        { family: 'review', gate: 'frozen-first' },
        { family: 'review', gate: 'frozen-second' },
      ],
      coordinates: [{ risk: 'high', boundary: 'not-touching' }],
    };
    const outcome = decide(def, state);
    if (outcome.kind !== 'admit') throw new Error(`the edge delegate->review gave '${outcome.kind}'`);
    const emitted = phaseMoveEvents(def, state, outcome.move, floor, tierGate);
    const expectedGates = [
      { family: 'review', gate: 'frozen-first' },
      { family: 'review', gate: 'frozen-second' },
      { family: 'review', gate: 'tier-low' },
      { family: 'review', gate: 'tier-high' },
    ];
    const expectedEntered = {
      type: 'phase.entered',
      from: 'delegate',
      to: 'review',
      trigger: 'execute-transition',
      metadata: {
        phase: 'review',
        kind: 'REVIEW',
        resolver: 'review-contract',
        resolvedGates: expectedGates,
        riskTier: 'high',
        boundaryTouching: false,
        posture: 'read-only',
        policySource: 'builtin',
        mode: 'enforce',
      },
    };
    expect(emitted.resolvedGates).toEqual(expectedGates);
    expect(emitted.events.find((event) => event.type === 'phase.entered')).toEqual(expectedEntered);
  });
});
