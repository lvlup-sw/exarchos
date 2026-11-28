// Tests for `explainDecision` over real decisions from `runTransitionCommand`,
// with a recording appender and no backend. A denial carries per-requirement
// results, the policy identity, a stable reason code, and a remediation for each
// unsatisfied requirement. A waiver-driven allow shows the waived failure and
// the waiver ID. The explanation of a deny never gives an allow and does not
// change the decided input. Each next action parses with the remediation schema.
import { describe, it, expect } from 'vitest';

import type {
  DecideOnceContext,
  DecideOnceDecision,
} from '../../../../src/events/atomic-appender.js';
import { RemediationActionSchema } from '../../../../src/workflow/admission/remediation.js';
import { STABLE_ERROR_REGISTRY } from '../../../../src/contract/error-families.js';
import {
  runTransitionCommand,
  type AdmissionDecider,
  type TransitionCommandInput,
  type TransitionDecided,
} from '../../../../src/workflow/admission/transition-command.js';
import { resolveRequirements } from '../../../../src/workflow/admission/requirement-resolution.js';
import { freezeRequirements } from '../../../../src/workflow/admission/freeze-requirements.js';
import { buildRequirementContext } from '../../../../src/workflow/admission/requirement-context.js';
import {
  compileEdgeCondition,
  type EdgeConditionDeclaration,
} from '../../../../src/workflow/admission/edge-condition.js';
import type { EdgeConditionFacts } from '../../../../src/workflow/admission/edge-condition-evaluate.js';
import type { EdgeCandidate } from '../../../../src/workflow/admission/edge-condition-select.js';
import { createEvidenceSubject } from '../../../../src/workflow/admission/evidence-subject.js';
import {
  createCapabilityAuthority,
  POLICY_CAPABILITY,
} from '../../../../src/workflow/admission/policy-authority.js';
import {
  AdmissionEvidenceV1Schema,
  OperationIdSchema,
  PhaseAttemptIdSchema,
  PolicyIdSchema,
  WaiverProvenanceV1Schema,
  type AdmissionEvidenceV1,
  type ContentDigestV1,
  type WaiverProvenanceV1,
} from '../../../../src/workflow/admission/types.js';
import type { ResolvedGate } from '../../../../src/workflow/phase-kind.js';
import { explainDecision, deriveWaivable } from '../../../../src/workflow/admission/decision-explanation.js';

const AT = '2026-08-03T12:00:00.000Z';
const EXPIRES = '2027-08-03T12:00:00.000Z';
const digestA: ContentDigestV1 = { algorithm: 'sha256', value: 'a'.repeat(64) };
const digestB: ContentDigestV1 = { algorithm: 'sha256', value: 'b'.repeat(64) };

const phaseAttemptId = PhaseAttemptIdSchema.parse('phase-attempt-explain-001');
const subject = createEvidenceSubject(
  { kind: 'phase-attempt', phaseAttemptId },
  { phase: 'gather', attempt: 1 },
);

const declaredGate: ResolvedGate = { family: 'ladder', gate: 'check_static_analysis' };
const requirementContext = buildRequirementContext({
  phaseKind: 'GATHER',
  risk: 'low',
  boundary: false,
  reliability: 'reliable',
  declaredGates: [declaredGate],
  policy: { minimumApprovals: 0, waivable: true },
});

const gateRequirementId = (() => {
  const resolved = resolveRequirements(requirementContext);
  const frozen = freezeRequirements({ resolved, phaseAttemptId, subject });
  const first = frozen.requirements[0];
  if (first === undefined) throw new Error('fixture: expected one frozen requirement');
  return first.requirementId;
})();

const PRODUCER_ID = 'producer.gate-runner';
const WAIVER_ACTOR_ID = 'principal.release-authority';
const authority = createCapabilityAuthority([
  { principalId: PRODUCER_ID, capabilities: [POLICY_CAPABILITY.ISSUE_GATE_EVIDENCE] },
  { principalId: WAIVER_ACTOR_ID, capabilities: [POLICY_CAPABILITY.GRANT_WAIVER] },
]);

const gateEvidence = (verdict: 'pass' | 'fail' | 'indeterminate'): AdmissionEvidenceV1 =>
  AdmissionEvidenceV1Schema.parse({
    contractVersion: '1.0',
    evidenceId: `evidence.${verdict}`,
    requirementId: gateRequirementId,
    phaseAttemptId,
    subject,
    producer: {
      producerId: PRODUCER_ID,
      providerRef: 'provider.static-analysis',
      providerVersion: '1.0.0',
      invocationId: 'invocation-001',
    },
    policyId: 'policy-001',
    policyDigest: digestA,
    contentDigest: digestB,
    createdAt: AT,
    kind: 'gate',
    verdict,
  });

const issuedWaiver: WaiverProvenanceV1 = WaiverProvenanceV1Schema.parse({
  contractVersion: '1.0',
  waiverId: 'waiver.gate-001',
  actor: {
    principalKind: 'operator',
    principalId: WAIVER_ACTOR_ID,
    role: 'release-authority',
  },
  authorization: {
    authorizationId: 'authorization-waiver-1',
    posture: 'task-isolated',
    capabilityIds: ['capability.grant-waiver'],
    resolverVersion: '1.0',
    resolvedAt: AT,
  },
  recordedAt: AT,
  event: 'issued',
  rationale: 'accepted risk for this phase attempt pending gate repair',
  scope: { kind: 'phase-attempt', phaseAttemptId },
  subjectDigest: subject.digest,
  expiresAt: EXPIRES,
  waivedRequirementIds: [gateRequirementId],
  policyId: 'policy-001',
  policyDigest: digestA,
});

const caller = {
  principalKind: 'agent',
  principalId: 'principal.orchestrator',
  role: 'orchestrator',
} as const;
const authorization = {
  authorizationId: 'authorization-001',
  posture: 'task-isolated',
  capabilityIds: ['capability.transition'],
  resolverVersion: '1.0',
  resolvedAt: AT,
} as const;

const declaration = { fields: { ready: 'boolean' } } as const satisfies EdgeConditionDeclaration;
const legalCondition = compileEdgeCondition(
  { kind: 'factEquals', field: 'ready', value: true },
  declaration,
);
const legalFacts: EdgeConditionFacts = { fields: { ready: true }, events: [] };
const legalEdge: EdgeCandidate = { edgeId: 'gather->plan', condition: legalCondition };

/** A recording appender that runs the closure over an empty stream and commits. */
class RecordingDecider implements AdmissionDecider {
  async decideOnce<TResult>(
    _operationId: string,
    _requestDigest: string,
    closure: (ctx: DecideOnceContext) => DecideOnceDecision<TResult>,
  ): Promise<TResult> {
    const ctx: DecideOnceContext = { readStream: () => ({ events: [], version: 0 }) };
    return closure(ctx).result;
  }
}

function makeInput(overrides: {
  operationId?: string;
  activeEvidence?: readonly AdmissionEvidenceV1[];
  waivers?: readonly WaiverProvenanceV1[];
  authority?: ReturnType<typeof createCapabilityAuthority>;
}): TransitionCommandInput {
  return {
    appender: new RecordingDecider(),
    streamId: 'workflow.explain',
    operationId: OperationIdSchema.parse(overrides.operationId ?? 'operation-explain-1'),
    expectedVersion: 0,
    route: { candidates: [legalEdge], facts: legalFacts },
    lifecycle: {
      phaseAttemptId,
      subject,
      fromPhase: 'gather',
      toPhase: 'plan',
      trigger: 'execute-transition',
      featureId: 'feature-alpha',
    },
    admission: {
      requirementContext,
      activeEvidence: overrides.activeEvidence ?? [gateEvidence('pass')],
      waivers: overrides.waivers,
      authority: overrides.authority ?? authority,
      evaluatedAt: AT,
      freshnessHorizonMs: 3_600_000,
      policyId: PolicyIdSchema.parse('policy-001'),
      policyVersion: '1.0',
      policyDigest: digestA,
    },
    provenance: { caller, authorization },
  };
}

async function decide(overrides: Parameters<typeof makeInput>[0]): Promise<TransitionDecided> {
  const result = await runTransitionCommand(makeInput(overrides));
  if (result.outcome === 'route-blocked' || result.outcome === 'no-route') {
    throw new Error(`expected an admission decision, got ${result.outcome}`);
  }
  return result;
}

describe('explainDecision — a denial is fully explained (no unexplained denial)', () => {
  /**
   * The policy identity holds references, not copies of policy material. The
   * policy is waivable, but missing evidence can be produced, so the remediation
   * is the safe verb `run_gate`.
   */
  it('Deny_Missing_CarriesResults_Identity_StableReason_AndASafeVerb', async () => {
    const decided = await decide({ activeEvidence: [] });
    const explanation = explainDecision(decided);

    expect(explanation.verdict).toBe('deny');
    expect(explanation.outcome).toBe('denied');
    expect(explanation.phaseChanged).toBe(false);

    expect(explanation.policyIdentity.policyId).toBe(decided.decision.policyId);
    expect(explanation.policyIdentity.policyVersion).toBe('1.0');
    expect(explanation.policyIdentity.policyDigest).toEqual(digestA);
    expect(explanation.policyIdentity.requirementSetDigest).toEqual(
      decided.decision.requirementSetDigest,
    );
    expect(explanation.decisionId).toBe(decided.decision.decisionId);

    expect(explanation.requirementResults).toHaveLength(1);
    const [result] = explanation.requirementResults;
    expect(result?.status).toBe('denied');
    expect(explanation.unsatisfied).toHaveLength(1);
    const unsatisfied = explanation.unsatisfied[0]!;
    expect(unsatisfied.requirementId).toBe(gateRequirementId);
    expect(unsatisfied.reason).toBe('missing');
    expect(unsatisfied.stableReason).toBe('AUTHORIZATION_DENIED');
    expect(unsatisfied.stableReason in STABLE_ERROR_REGISTRY).toBe(true);

    expect(unsatisfied.remediation.kind).toBe('action');
    if (unsatisfied.remediation.kind !== 'action') throw new Error('Expected a remediation action');
    expect(unsatisfied.remediation.action.verb).toBe('run_gate');
    expect(() => RemediationActionSchema.parse(unsatisfied.remediation.action)).not.toThrow();
    expect(explanation.terminalReasons).toEqual([]);
  });

  it('Deny_EveryUnsatisfiedRequirement_HasARemediation_NeverAGap', async () => {
    const decided = await decide({ activeEvidence: [] });
    const explanation = explainDecision(decided);
    for (const unsatisfied of explanation.unsatisfied) {
      const isSafeVerb = unsatisfied.remediation.kind === 'action';
      const isTerminal = unsatisfied.remediation.kind === 'terminal';
      expect(isSafeVerb || isTerminal).toBe(true);
    }
    expect(explanation.unsatisfied.length).toBeGreaterThan(0);
  });

  /** Each next action is inert data with no function value. */
  it('Deny_ExplainingNeverFlipsToAllow_AndNeverMutatesTheDecidedInput', async () => {
    const decided = await decide({ activeEvidence: [] });
    const before = JSON.stringify(decided);

    const explanation = explainDecision(decided);

    expect(explanation.verdict).toBe('deny');
    expect(explanation.requirementResults.some((r) => r.status === 'satisfied')).toBe(false);
    expect(JSON.stringify(decided)).toBe(before);
    for (const { remediation } of explanation.unsatisfied) {
      if (remediation.kind !== 'action') continue;
      for (const value of Object.values(remediation.action)) {
        expect(typeof value).not.toBe('function');
      }
    }
  });
});

describe('explainDecision — allow and waiver-driven allow', () => {
  it('Allow_Satisfied_ReportsNoUnsatisfiedNoWaivedAndNoTerminalReasons', async () => {
    const decided = await decide({ activeEvidence: [gateEvidence('pass')] });
    const explanation = explainDecision(decided);

    expect(explanation.verdict).toBe('allow');
    expect(explanation.phaseChanged).toBe(true);
    expect(explanation.requirementResults[0]?.status).toBe('satisfied');
    expect(explanation.unsatisfied).toEqual([]);
    expect(explanation.waivedFailures).toEqual([]);
    expect(explanation.terminalReasons).toEqual([]);
  });

  /**
   * A scoped, authorized, unexpired waiver rescues a failing gate. Admission
   * succeeds, but the explanation must show the failure and the waiver.
   */
  it('WaiverDrivenAllow_SurfacesTheWaivedFailureAndTheWaiverId', async () => {
    const decided = await decide({
      activeEvidence: [gateEvidence('fail')],
      waivers: [issuedWaiver],
    });
    const explanation = explainDecision(decided);

    expect(explanation.verdict).toBe('allow');
    expect(explanation.phaseChanged).toBe(true);

    const waivedResult = explanation.requirementResults.find((r) => r.status === 'waived');
    expect(waivedResult).toBeDefined();
    if (waivedResult?.status === 'waived') {
      expect(waivedResult.reason).toBe('failed');
      expect(waivedResult.stableReason).toBe('AUTHORIZATION_DENIED');
      expect(waivedResult.waiverId).toBe('waiver.gate-001');
    }

    expect(explanation.waivedFailures).toHaveLength(1);
    const waived = explanation.waivedFailures[0]!;
    expect(waived.requirementId).toBe(gateRequirementId);
    expect(waived.reason).toBe('failed');
    expect(waived.waiverId).toBe('waiver.gate-001');
    expect(explanation.waiverIds).toContain('waiver.gate-001');

    expect(explanation.unsatisfied).toEqual([]);
    expect(explanation.terminalReasons).toEqual([]);
  });
});

describe('explainDecision — indeterminate fails closed with a retry verb', () => {
  it('Indeterminate_UndecidedGate_ExplainedWithACodeAndARetryAction', async () => {
    const decided = await decide({ activeEvidence: [gateEvidence('indeterminate')] });
    const explanation = explainDecision(decided);

    expect(explanation.verdict).toBe('indeterminate');
    expect(explanation.phaseChanged).toBe(false);

    const result = explanation.requirementResults[0];
    expect(result?.status).toBe('indeterminate');
    if (result?.status === 'indeterminate') {
      expect(result.code).toBe('EVALUATOR_FAILED');
      expect(result.remediation.verb).toBe('retry_transition');
      expect(() => RemediationActionSchema.parse(result.remediation)).not.toThrow();
    }
  });
});

describe('deriveWaivable — read faithfully from the persisted decision', () => {
  it('Deny_WithWaivablePolicy_DerivesWaivableTrueFromTheRecord', async () => {
    const decided = await decide({ activeEvidence: [] });
    expect(deriveWaivable(decided.decision)).toBe(true);
  });

  it('Allow_WithAWaivedRequirement_DerivesWaivableTrue', async () => {
    const decided = await decide({
      activeEvidence: [gateEvidence('fail')],
      waivers: [issuedWaiver],
    });
    expect(deriveWaivable(decided.decision)).toBe(true);
  });
});
