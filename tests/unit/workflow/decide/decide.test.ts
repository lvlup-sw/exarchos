/**
 * These tests compare the pure decide over a definition with the legacy executor.
 * The corpus supplies recorded cases. Authored definitions supply the settlement edges.
 * The decide differs from it only on the six known legacy defects, and only toward deny.
 *
 * @oracle-sources: ../__fixtures__/transition-admission-corpus.ts, ../../../../src/workflow/decide/decide.ts
 */
import { describe, expect, it } from 'vitest';

import {
  BUILT_IN_WORKFLOW_TYPES,
  builtInDefinition,
  kernelOf,
  type BuiltInWorkflowType,
} from '../../../../src/workflow/definitions/built-in.js';
import type { ExarchosDefinition } from '../../../../src/workflow/definitions/extension.js';
import { compileDecideDefinition, type DecideDefinition } from '../../../../src/workflow/decide/edges.js';
import { decide, type DecideOutcome } from '../../../../src/workflow/decide/decide.js';
import { pinnedExtensionOf } from '../../../../src/workflow/decide/pinned.js';
import {
  transitionAdmissionCorpus,
  type LegacyTransitionFixture,
} from '../__fixtures__/transition-admission-corpus.js';

/** The six fixtures where the legacy path admits a fail-shaped state and the edge conditions deny it. */
const THE_SIX: readonly string[] = [
  'bypass-always-pass-implementation-ignores-fail-shaped-state',
  'bypass-empty-task-collection-is-complete',
  'debug-debug-implement-to-debug-validate-fail',
  'debug-hotfix-implement-to-hotfix-validate-fail',
  'debug-investigate-to-cancelled-fail',
  'refactor-polish-implement-to-polish-validate-fail',
];

/** The three fixtures that the admission engine denies on evidence, and that the legacy guard allows. */
const THE_EVIDENCE_FIXTURES: readonly string[] = [
  'bypass-patched-plan-approval-is-authoritative',
  'bypass-patched-review-status-is-authoritative',
  'bypass-stale-gate-event-is-not-consulted',
];

/** Returns the compiled definition of a built-in type, with no skip. */
function defOf(type: BuiltInWorkflowType): DecideDefinition {
  return compileDecideDefinition(type, builtInDefinition(type));
}

/** Returns the guard input of a corpus fixture: its state at its source phase. */
function inputOf(fixture: LegacyTransitionFixture): Record<string, unknown> {
  return { ...fixture.state, phase: fixture.from };
}

function verdictOf(fixture: LegacyTransitionFixture): string | undefined {
  const result = decide(defOf(fixture.workflowType), inputOf(fixture));
  return 'verdicts' in result
    ? result.verdicts.find((verdict) => verdict.to === fixture.to)?.verdict
    : undefined;
}

/** Returns the transition id of an admitted move, or the edge kind of a universal move. Another outcome gives its kind. */
function moveOf(outcome: DecideOutcome): string {
  if (outcome.kind !== 'admit') return outcome.kind;
  return outcome.move.transitionId;
}

/** Returns the non-final steps of a built-in type, in kernel order. */
function nonFinalSteps(type: BuiltInWorkflowType): readonly string[] {
  return builtInDefinition(type)
    .steps.filter((step) => !step.isTerminal)
    .map((step) => step.stepId);
}

/** Returns a copy of the discovery definition whose first edge routes on a string fact that can be absent. */
function discoveryWithAbsentRoute(): ExarchosDefinition {
  const definition = builtInDefinition('discovery');
  const edge = definition.exarchos.edges['gathering->synthesizing'];
  if (edge === undefined) throw new Error('the discovery definition has no gathering edge');
  return {
    ...definition,
    exarchos: {
      ...definition.exarchos,
      edges: {
        ...definition.exarchos.edges,
        'gathering->synthesizing': {
          ...edge,
          route: { kind: 'factEquals', field: 'triage.symptom', value: 'seen' },
        },
      },
    },
  };
}

describe('the pure decide over a definition', () => {
  it('Decide_FrozenCorpus_PreservesTheKnownDenialsAndEvidencePasses', () => {
    expect(transitionAdmissionCorpus).toHaveLength(127);
    const verdicts = transitionAdmissionCorpus.map((fixture) => ({
      id: fixture.id,
      frozen: fixture.expected.verdict,
      actual: verdictOf(fixture),
    }));
    const changed = verdicts.filter(({ frozen, actual }) => frozen !== actual);
    expect(changed.map(({ id }) => id).sort()).toEqual(THE_SIX);
    expect(changed.map(({ frozen, actual }) => [frozen, actual])).toEqual(THE_SIX.map(() => ['allow', 'deny']));
    const evidence = transitionAdmissionCorpus.filter((fixture) => THE_EVIDENCE_FIXTURES.includes(fixture.id));
    expect(evidence.map((fixture) => fixture.id).sort()).toEqual(THE_EVIDENCE_FIXTURES);
    expect(evidence.map(verdictOf)).toEqual(['allow', 'allow', 'allow']);
  });

  it('Decide_Settle_OneTwoAndZeroAdmittedEdges', () => {
    const def = defOf('feature');
    const one = decide(def, { phase: 'plan-review', planReview: { approved: true } });
    const two = decide(def, { phase: 'plan-review', planReview: { approved: true, gapsFound: true } });
    const zero = decide(def, { phase: 'plan-review' });
    const verdictsOf = (outcome: DecideOutcome): readonly string[] =>
      outcome.kind === 'admit' || outcome.kind === 'stay'
        ? outcome.verdicts.map((verdict) => `${verdict.transitionId} ${verdict.verdict}`)
        : [outcome.kind];
    expect([moveOf(one), two.kind, zero.kind]).toEqual(['plan-review->delegate', 'stay', 'stay']);
    expect(verdictsOf(two)).toEqual([
      'plan-review->delegate allow',
      'plan-review->blocked deny',
      'plan-review->plan allow',
    ]);
    expect(verdictsOf(zero)).toEqual([
      'plan-review->delegate deny',
      'plan-review->blocked deny',
      'plan-review->plan deny',
    ]);
  });

  it('Decide_AnIndeterminateCondition_FailsClosed', () => {
    const def = compileDecideDefinition('discovery', discoveryWithAbsentRoute());
    const input = { phase: 'gathering', artifacts: { sources: ['notes.md'] } };
    const settle = decide(def, input);
    const known = decide(def, { ...input, triage: { symptom: 'seen' } });
    expect(settle).toMatchObject({
      kind: 'stay',
      verdicts: [{ transitionId: 'gathering->synthesizing', verdict: 'indeterminate' }],
    });
    expect(moveOf(known)).toBe('gathering->synthesizing');
  });

  /**
   * A skip routes each incoming edge of the skipped step to each outgoing target. The new edge takes the route and the
   * presence probe of the outgoing edge with no skip. It does not take those of the incoming edge.
   * A feature at `plan` with a skip of `plan-review` and no exhausted revisions does not reach `blocked`.
   */
  it('CompileDecideDefinition_SkipPhases_ARerouteTakesTheOutgoingRoute', () => {
    const rerouted = BUILT_IN_WORKFLOW_TYPES.flatMap((type) => {
      const definition = builtInDefinition(type);
      const unskipped = defOf(type);
      return nonFinalSteps(type)
        .filter((stepId) => stepId !== definition.entryStepId && !(type === 'debug' && stepId === 'blocked'))
        .flatMap((stepId) =>
          compileDecideDefinition(type, definition, [stepId])
            .edges.filter((edge) => !unskipped.edges.some((kept) => kept.transitionId === edge.transitionId && kept.from === edge.from && kept.to === edge.to))
            .map((edge) => {
              const outgoing = unskipped.edges.filter((candidate) => candidate.from === stepId && candidate.to === edge.to);
              const incoming = unskipped.edges.filter((candidate) => candidate.to === stepId && candidate.from === edge.from);
              return {
                reroute: `${type} skip ${stepId} ${edge.transitionId}`,
                outgoingCount: outgoing.length,
                incomingRouteDiffers: incoming.some((candidate) => JSON.stringify(candidate.route.node) !== JSON.stringify(edge.route.node)),
                decide: { route: edge.route.node, presence: edge.presence?.node },
                outgoing: { route: outgoing[0]?.route.node, presence: outgoing[0]?.presence?.node },
              };
            }),
        );
    });
    const blocked = decide(
      compileDecideDefinition('feature', builtInDefinition('feature'), ['plan-review']),
      { phase: 'plan', artifacts: { plan: 'plans/plan.md' } },
    );

    expect(rerouted).toHaveLength(51);
    expect(rerouted.filter((row) => row.outgoingCount !== 1)).toEqual([]);
    expect(rerouted.filter((row) => row.incomingRouteDiffers)).toHaveLength(29);
    expect(rerouted.map((row) => ({ reroute: row.reroute, nodes: row.decide }))).toEqual(
      rerouted.map((row) => ({ reroute: row.reroute, nodes: row.outgoing })),
    );
    expect(blocked).toMatchObject({
      from: 'plan',
      verdicts: expect.arrayContaining([
        { transitionId: 'plan->blocked', to: 'blocked', verdict: 'deny', falseFacts: ['planReview.revisionsExhausted'] },
      ]),
    });
  });

  it('PinnedExtensionOf_AKernelOnlyDefinition_GivesNone', () => {
    expect(pinnedExtensionOf(kernelOf(builtInDefinition('feature')))).toBeUndefined();
  });

  it('PinnedExtensionOf_ABuiltInDefinition_GivesItsExtension', () => {
    const definition = builtInDefinition('feature');
    expect(pinnedExtensionOf(definition)).toEqual(definition.exarchos);
  });
});
