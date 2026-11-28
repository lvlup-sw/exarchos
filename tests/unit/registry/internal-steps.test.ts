/**
 * The internal step table holds the eight checks that settle runs as steps of its segments.
 * These tests prove that the steps are outside the registry and its projections.
 * They also prove that every segment step resolves to a step.
 * The walkers that need owners, emissions and gate classes still see each step.
 *
 * @oracle-sources: ../../../src/registry/internal-steps.ts, the list of the eight settle checks written in this file
 */
import { describe, expect, it } from 'vitest';

import { evaluateActionContractClosure } from '../../../src/contract/action-contract-closure.js';
import { declaredEmissionEdges } from '../../../src/events/registration-validate.js';
import {
  INTERNAL_STEPS,
  INTERNAL_STEP_TOOL,
  RETIRED_ACTIONS,
  TOOL_REGISTRY,
  buildRegistrationSchema,
  findInternalStep,
  findStepOrAction,
  normalizeActionContract,
  withInternalSteps,
} from '../../../src/registry.js';
import { CRITIC_STAGE, TASK_COMPLETION, TASK_FIX } from '../../../src/runbooks/definitions.js';
import { ACTION_HANDLERS } from '../../../src/verbs/composite.js';
import { compileIntent } from '../../../src/verbs/execute/compile.js';
import { productionExecuteDeps } from '../../../src/verbs/execute/executor.js';
import { VERIFICATION_GATE_NAMES } from '../../../src/workflow/verification-policy.js';

/** The eight checks that become internal steps of settle. */
const SETTLE_STEPS = [
  'check_contract_drift',
  'check_mock_boundary',
  'check_integration_suite',
  'check_static_analysis',
  'task_complete',
  'check_security_scan',
  'check_invariant_conformance',
  'check_review_verdict',
];

/** The orchestrate actions of the registry, as the MCP adapter and the CLI read them. */
function orchestrateActions() {
  const tool = TOOL_REGISTRY.find((candidate) => candidate.name === INTERNAL_STEP_TOOL);
  if (tool === undefined) throw new Error('the registry has no orchestrate tool');
  return tool.actions;
}

describe('the internal step table', () => {
  /** Each step is outside the registry, its MCP registration schema refuses the name, and its retired row names settle. */
  it('InternalSteps_EightSettleChecks_AreOutsideTheRegistryAndTheirRowsNameSettle', () => {
    expect(INTERNAL_STEPS.map((step) => step.name).sort()).toEqual([...SETTLE_STEPS].sort());
    const registered = new Set(orchestrateActions().map((action) => action.name));
    const registration = buildRegistrationSchema(orchestrateActions());
    for (const name of SETTLE_STEPS) {
      expect(registered.has(name), name).toBe(false);
      expect(registration.safeParse({ action: name }).success, name).toBe(false);
      const row = RETIRED_ACTIONS.find((entry) => entry.tool === INTERNAL_STEP_TOOL && entry.action === name);
      expect(row?.code, name).toBe('ACTION_RETIRED');
      expect(row?.successor, name).toBe('settle internal step');
    }
    expect(findInternalStep('exarchos_view', 'check_static_analysis')).toBeUndefined();
    expect(findInternalStep(INTERNAL_STEP_TOOL, 'task_claim')).toBeUndefined();
  });

  /** Every orchestrate step of the task-completion, task-fix and critic-stage segments resolves to a step, and the handler table runs it. */
  it('InternalSteps_EachSegmentStep_ResolvesToAStepThatTheHandlerTableRuns', () => {
    for (const runbook of [TASK_COMPLETION, TASK_FIX, CRITIC_STAGE]) {
      const steps = runbook.steps.filter((step) => step.tool === INTERNAL_STEP_TOOL);
      expect(steps.length, runbook.id).toBeGreaterThan(0);
      for (const step of steps) {
        expect(findInternalStep(step.tool, step.action), `${runbook.id} ${step.action}`).toBeDefined();
        expect(findStepOrAction(step.tool, step.action), `${runbook.id} ${step.action}`).toBe(findInternalStep(step.tool, step.action));
        expect(ACTION_HANDLERS[step.action], `${runbook.id} ${step.action}`).toBeTypeOf('function');
      }
    }
  });

  /** The production compiler builds the task-completion segment from the steps, so each leaf carries the contract of its step. */
  it('InternalSteps_TaskCompletionSegment_CompilesItsLeavesFromTheSteps', () => {
    const compiled = compileIntent(
      'task-completion',
      { streamId: 'internal-steps-feature' },
      { taskId: 'T-01', worktreePath: '/tmp/internal-steps-worktree', riskTier: 'high', boundaryTouching: true, baseRef: 'main' },
      productionExecuteDeps(ACTION_HANDLERS, INTERNAL_STEP_TOOL),
    );
    expect(compiled.ok, JSON.stringify(compiled)).toBe(true);
    if (!compiled.ok) return;
    expect(compiled.segment.leaves.map((leaf) => leaf.action)).toEqual(TASK_COMPLETION.steps.map((step) => step.action));
    for (const leaf of compiled.segment.leaves) {
      expect(leaf.contract, leaf.action).toEqual(findInternalStep(leaf.tool, leaf.action)?.actionContract);
    }
  });

  /** Each verification gate keeps the gate class that a claim cites as its evidence kind. */
  it('InternalSteps_EachVerificationGate_KeepsItsGateClass', () => {
    for (const name of VERIFICATION_GATE_NAMES) {
      const gateClass = findInternalStep(INTERNAL_STEP_TOOL, name)?.gate?.gateClass;
      expect(typeof gateClass === 'string' && gateClass.length > 0, name).toBe(true);
    }
  });

  /** The emission edges of the boot weld keep the owner of each append that a step declares. A walker of the bare registry sees none of them. */
  it('InternalSteps_EmissionWalkers_KeepTheOwnerOfEachDeclaredAppend', () => {
    const edges = declaredEmissionEdges();
    const owned = (action: string, event: string) =>
      edges.some((edge) => edge.action === action && edge.event === event && edge.declaringTool === INTERNAL_STEP_TOOL);
    expect(owned('check_static_analysis', 'admission.evidence-recorded')).toBe(true);
    expect(owned('check_integration_suite', 'gate.executed')).toBe(true);
    expect(owned('task_complete', 'task.completed')).toBe(true);
    const bare = declaredEmissionEdges(TOOL_REGISTRY);
    expect(bare.some((edge) => SETTLE_STEPS.includes(edge.action))).toBe(false);
    const merged = withInternalSteps(TOOL_REGISTRY).find((tool) => tool.name === INTERNAL_STEP_TOOL);
    expect(merged?.actions.length).toBe(orchestrateActions().length + INTERNAL_STEPS.length);
  });

  /**
   * Settle admission still evaluates the contract of each step, so each step contract stays closed.
   * Every dimension is present or carries a reason, and every event and capability that it names is live.
   * The live closure walks only the registry, so this case covers the steps. A step that names an unknown event fails.
   */
  it('InternalSteps_EachStepContract_IsClosed', () => {
    const subjects = INTERNAL_STEPS.map((step) => ({
      actionId: `${INTERNAL_STEP_TOOL}.${step.name}`,
      contract: normalizeActionContract(step.actionContract, { annotations: step.annotations }),
    }));
    const result = evaluateActionContractClosure({ subjects });
    expect(result.subjectCount).toBe(SETTLE_STEPS.length);
    expect(result.findings).toEqual([]);
    expect(result.closed).toBe(true);

    const [first, ...rest] = subjects;
    const broken = { ...first!, contract: { ...(first!.contract as Record<string, unknown>), emissions: { kind: 'declared',
      values: [{ event: 'no.such-event', condition: 'always', owner: 'orchestrate', role: 'primary' }] } } };
    const refused = evaluateActionContractClosure({ subjects: [broken, ...rest] });
    expect(refused.closed).toBe(false);
    expect(refused.findings.map((f) => f.dimension)).toEqual(['emissions']);
    expect(refused.findings[0]?.message).toContain('no.such-event');
  });
});

