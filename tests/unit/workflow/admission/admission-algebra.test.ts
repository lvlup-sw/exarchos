/**
 * Tests for the evidence and admission algebra schemas. Bare booleans do not
 * satisfy a requirement, and malformed subjects and content digests fail.
 * The admission event vocabulary and its requirements and outcomes are closed.
 */
import { describe, expect, it } from 'vitest';
import {
  ADMISSION_EVENT_TYPES,
  ADMISSION_RUNTIME_CONTRACT_VERSION,
  AdmissionDecisionRecordV1Schema,
  AdmissionEvidenceV1Schema,
  AdmissionRequirementV1Schema,
  ContentDigestV1Schema,
  EvidenceSubjectV1Schema,
  RequirementIdSchema,
  WaiverProvenanceV1Schema,
} from '../../../../src/workflow/admission/types.js';
import {
  EvidenceSubjectValidationError,
  createEvidenceSubject,
  verifyEvidenceSubject,
} from '../../../../src/workflow/admission/evidence-subject.js';
import {
  mapExternalToInternalType,
  mapInternalToExternalType,
} from '../../../../src/workflow/events.js';
import { INTERNAL_ADMISSION_EVENT_TYPES } from '../../../../src/events/schemas.js';

const SHA256_A = 'a'.repeat(64);
const SHA256_B = 'b'.repeat(64);
const AT = '2026-07-21T19:00:00.000Z';

const digest = (value = SHA256_A) =>
  ({ algorithm: 'sha256' as const, value });

const subject = {
  kind: 'task' as const,
  taskId: 'task-002',
  digest: digest(),
};

const producer = {
  producerId: 'producer.gate-runner',
  providerRef: 'provider.static-analysis',
  providerVersion: '1.3.0',
  invocationId: 'invocation-001',
} as const;

const actor = {
  principalKind: 'operator' as const,
  principalId: 'principal-001',
  role: 'release-authority',
} as const;

const authorization = {
  authorizationId: 'authorization-001',
  posture: 'shared-mutating' as const,
  capabilityIds: ['capability.issue-waiver'],
  resolverVersion: '1.0',
  resolvedAt: AT,
} as const;

const decisionBase = {
  contractVersion: ADMISSION_RUNTIME_CONTRACT_VERSION,
  decisionId: 'decision-001',
  operationId: 'operation-001',
  phaseAttemptId: 'phase-attempt-001',
  policyId: 'policy-001',
  policyVersion: '1.0',
  policyDigest: digest(),
  requirementSetDigest: digest(SHA256_B),
  inputDigest: digest(),
  evidenceIds: ['evidence-001'],
  waiverIds: [],
  decidedAt: AT,
} as const;

describe('bare booleans cannot satisfy requirements', () => {
  it('AdmissionAlgebra_BareBoolean_CannotSatisfyRequirement', () => {
    expect(AdmissionRequirementV1Schema.safeParse(true).success).toBe(false);
    expect(AdmissionRequirementV1Schema.safeParse(false).success).toBe(false);
  });

  it('AdmissionAlgebra_BareBoolean_CannotSubstituteForEvidence', () => {
    expect(AdmissionEvidenceV1Schema.safeParse(true).success).toBe(false);
    expect(AdmissionEvidenceV1Schema.safeParse(false).success).toBe(false);
  });

  it('AdmissionAlgebra_BareBoolean_CannotSubstituteForDecision', () => {
    expect(AdmissionDecisionRecordV1Schema.safeParse(true).success).toBe(false);
    expect(AdmissionDecisionRecordV1Schema.safeParse(false).success).toBe(false);
  });

  it('AdmissionAlgebra_PassedBoolean_CannotSatisfyEvidenceVerdict', () => {
    const evidenceWithBooleanVerdict = {
      contractVersion: '1.0',
      evidenceId: 'evidence-001',
      requirementId: 'requirement-gate',
      phaseAttemptId: 'phase-attempt-001',
      subject,
      producer,
      policyId: 'policy-001',
      policyDigest: digest(),
      contentDigest: digest(SHA256_B),
      createdAt: AT,
      kind: 'gate',
      verdict: true,
    };
    expect(AdmissionEvidenceV1Schema.safeParse(evidenceWithBooleanVerdict).success).toBe(
      false,
    );
  });

  it('AdmissionAlgebra_PassedField_CannotReplaceStructuredDecision', () => {
    expect(
      AdmissionDecisionRecordV1Schema.safeParse({ passed: true }).success,
    ).toBe(false);
    expect(
      AdmissionDecisionRecordV1Schema.safeParse({
        outcome: true,
        satisfiedRequirementIds: [],
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_BooleanOutcome_CannotReplaceStringOutcome', () => {
    const decisionWithBooleanOutcome = {
      ...decisionBase,
      outcome: true,
      satisfiedRequirementIds: ['requirement-001'],
      waivedRequirementIds: [],
    };
    expect(
      AdmissionDecisionRecordV1Schema.safeParse(decisionWithBooleanOutcome).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_BooleanRequirementKind_IsRejected', () => {
    const reqWithBoolKind = {
      contractVersion: '1.0',
      kind: true,
      requirementId: 'requirement-001',
      phaseAttemptId: 'phase-attempt-001',
      subject,
      gateId: 'gate.static-analysis',
    };
    expect(AdmissionRequirementV1Schema.safeParse(reqWithBoolKind).success).toBe(false);
  });

  it('AdmissionAlgebra_UntypedObject_CannotSatisfyRequirement', () => {
    expect(
      AdmissionRequirementV1Schema.safeParse({
        contractVersion: '1.0',
        requirementId: 'requirement-001',
        phaseAttemptId: 'phase-attempt-001',
        subject,
      }).success,
    ).toBe(false);
  });
});

describe('malformed evidence subjects are rejected', () => {
  it('AdmissionAlgebra_MissingSubjectKind_IsRejected', () => {
    expect(
      EvidenceSubjectV1Schema.safeParse({
        taskId: 'task-002',
        digest: digest(),
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_UnknownSubjectKind_IsRejected', () => {
    expect(
      EvidenceSubjectV1Schema.safeParse({
        kind: 'unknown-kind',
        unknownId: 'id-001',
        digest: digest(),
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_MissingSubjectId_IsRejected', () => {
    expect(
      EvidenceSubjectV1Schema.safeParse({
        kind: 'task',
        digest: digest(),
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_NullSubject_IsRejected', () => {
    expect(EvidenceSubjectV1Schema.safeParse(null).success).toBe(false);
    expect(EvidenceSubjectV1Schema.safeParse(undefined).success).toBe(false);
  });

  it('AdmissionAlgebra_BooleanSubject_IsRejected', () => {
    expect(EvidenceSubjectV1Schema.safeParse(true).success).toBe(false);
    expect(EvidenceSubjectV1Schema.safeParse(false).success).toBe(false);
  });

  it('AdmissionAlgebra_SubjectWithExtraFields_IsRejected', () => {
    expect(
      EvidenceSubjectV1Schema.safeParse({
        kind: 'task',
        taskId: 'task-002',
        digest: digest(),
        extraField: 'should-be-rejected',
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_BlankSubjectId_IsRejected', () => {
    expect(
      EvidenceSubjectV1Schema.safeParse({
        kind: 'task',
        taskId: '',
        digest: digest(),
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_SubjectWithPathTraversal_IsRejected', () => {
    expect(
      EvidenceSubjectV1Schema.safeParse({
        kind: 'task',
        taskId: '../escape',
        digest: digest(),
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_MalformedSubject_RaisesValidationError', () => {
    expect(() =>
      verifyEvidenceSubject(
        { kind: 'task', digest: digest() },
        { content: 'test' },
      ),
    ).toThrow(
      expect.objectContaining({
        name: 'EvidenceSubjectValidationError',
        code: 'MISSING_SUBJECT_COMPONENT',
      }),
    );
  });

  it('AdmissionAlgebra_EverySubjectKind_RequiresMatchingIdField', () => {
    const kindsAndFields = [
      ['workflow', 'workflowId'],
      ['phase-attempt', 'phaseAttemptId'],
      ['wave', 'waveId'],
      ['task', 'taskId'],
      ['commit', 'commitId'],
      ['diff', 'diffId'],
      ['artifact', 'artifactId'],
    ] as const;

    for (const [kind, idField] of kindsAndFields) {
      const withoutId = { kind, digest: digest() };
      expect(
        EvidenceSubjectV1Schema.safeParse(withoutId).success,
        `${kind} without ${idField} should fail`,
      ).toBe(false);

      const withId = { kind, [idField]: 'test-001', digest: digest() };
      expect(
        EvidenceSubjectV1Schema.safeParse(withId).success,
        `${kind} with ${idField} should pass`,
      ).toBe(true);
    }
  });
});

describe('malformed artifact content digests are rejected', () => {
  it('AdmissionAlgebra_UnsupportedAlgorithm_IsRejected', () => {
    expect(
      ContentDigestV1Schema.safeParse({
        algorithm: 'md5',
        value: SHA256_A,
      }).success,
    ).toBe(false);

    expect(
      ContentDigestV1Schema.safeParse({
        algorithm: 'sha512',
        value: SHA256_A,
      }).success,
    ).toBe(false);
  });

  /** Uppercase, short, long, and non-hex digest values all fail. */
  it('AdmissionAlgebra_MalformedHexDigest_IsRejected', () => {
    expect(
      ContentDigestV1Schema.safeParse({
        algorithm: 'sha256',
        value: SHA256_A.toUpperCase(),
      }).success,
    ).toBe(false);

    expect(
      ContentDigestV1Schema.safeParse({
        algorithm: 'sha256',
        value: 'abc123',
      }).success,
    ).toBe(false);

    expect(
      ContentDigestV1Schema.safeParse({
        algorithm: 'sha256',
        value: SHA256_A + 'ff',
      }).success,
    ).toBe(false);

    expect(
      ContentDigestV1Schema.safeParse({
        algorithm: 'sha256',
        value: 'g'.repeat(64),
      }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_MissingDigestFields_IsRejected', () => {
    expect(ContentDigestV1Schema.safeParse({}).success).toBe(false);
    expect(
      ContentDigestV1Schema.safeParse({ algorithm: 'sha256' }).success,
    ).toBe(false);
    expect(
      ContentDigestV1Schema.safeParse({ value: SHA256_A }).success,
    ).toBe(false);
  });

  it('AdmissionAlgebra_DigestMismatch_IsRejectedByVerification', () => {
    const realSubject = createEvidenceSubject(
      { kind: 'task', taskId: 'task-001' },
      { content: 'original' },
    );

    expect(() =>
      verifyEvidenceSubject(realSubject, { content: 'tampered' }),
    ).toThrow(
      expect.objectContaining({
        name: 'EvidenceSubjectValidationError',
        code: 'DIGEST_MISMATCH',
      }),
    );
  });

  it('AdmissionAlgebra_TamperedDigestValue_IsRejected', () => {
    const realSubject = createEvidenceSubject(
      { kind: 'task', taskId: 'task-001' },
      { content: 'original' },
    );

    const tamperedSubject = {
      ...realSubject,
      digest: { algorithm: 'sha256' as const, value: SHA256_B },
    };

    expect(() =>
      verifyEvidenceSubject(tamperedSubject, { content: 'original' }),
    ).toThrow(
      expect.objectContaining({
        name: 'EvidenceSubjectValidationError',
        code: 'DIGEST_MISMATCH',
      }),
    );
  });

  it('AdmissionAlgebra_ValidDigest_VerifiesSuccessfully', () => {
    const content = { key: 'value', nested: { a: 1 } };
    const realSubject = createEvidenceSubject(
      { kind: 'artifact', artifactId: 'art-001' },
      content,
    );

    const verified = verifyEvidenceSubject(realSubject, content);
    expect(verified).toEqual(realSubject);
    expect(Object.isFrozen(verified)).toBe(true);
  });
});

describe('admission event vocabulary', () => {
  it('AdmissionAlgebra_EvidenceEvent_MatchesTheRegisteredType', () => {
    const name = 'admission.evidence-recorded';
    expect(INTERNAL_ADMISSION_EVENT_TYPES).toEqual([name]);
    expect(ADMISSION_EVENT_TYPES).toEqual({ EVIDENCE_RECORDED: name });
    expect(mapInternalToExternalType(name)).toBe(name);
    expect(mapExternalToInternalType(name)).toBe(name);
  });
});

describe('admission algebra exhaustiveness', () => {
  it('AdmissionAlgebra_RequirementKinds_AreExhaustive', () => {
    const kinds = ['gate-evidence', 'approval', 'corroboration'] as const;
    for (const kind of kinds) {
      const base = {
        contractVersion: '1.0',
        requirementId: `requirement-${kind}`,
        phaseAttemptId: 'phase-attempt-001',
        subject,
      };

      const specific =
        kind === 'gate-evidence'
          ? { ...base, kind, gateId: 'gate.test' }
          : kind === 'approval'
            ? { ...base, kind, approvalClass: 'approval.security', minimumApprovals: 1 }
            : {
                ...base,
                kind,
                sourceRequirementId: 'requirement-001',
                minimumIndependentSources: 2,
              };

      expect(
        AdmissionRequirementV1Schema.parse(specific).kind,
      ).toBe(kind);
    }
  });

  it('AdmissionAlgebra_EvidenceKinds_AreExhaustive', () => {
    const evidenceBase = {
      contractVersion: '1.0',
      evidenceId: 'evidence-001',
      requirementId: 'requirement-001',
      phaseAttemptId: 'phase-attempt-001',
      subject,
      producer,
      policyId: 'policy-001',
      policyDigest: digest(),
      contentDigest: digest(SHA256_B),
      createdAt: AT,
    };

    const gate = AdmissionEvidenceV1Schema.parse({
      ...evidenceBase,
      kind: 'gate',
      verdict: 'pass',
    });
    const approval = AdmissionEvidenceV1Schema.parse({
      ...evidenceBase,
      kind: 'approval',
      verdict: 'approved',
      attributedTo: actor,
    });

    expect([gate.kind, approval.kind].sort()).toEqual(['approval', 'gate']);
  });

  it('AdmissionAlgebra_DecisionOutcomes_AreExhaustive', () => {
    const outcomes = ['allow', 'deny', 'indeterminate'] as const;
    for (const outcome of outcomes) {
      const decision =
        outcome === 'allow'
          ? {
              ...decisionBase,
              outcome,
              satisfiedRequirementIds: ['r-001'],
              waivedRequirementIds: [],
            }
          : outcome === 'deny'
            ? {
                ...decisionBase,
                outcome,
                satisfiedRequirementIds: [],
                unsatisfiedRequirements: [
                  { requirementId: 'r-001', reason: 'missing' },
                ],
                remediation: [
                  {
                    action: 'run_gate',
                    requirementId: 'r-001',
                    gateId: 'gate.test',
                  },
                ],
              }
            : {
                ...decisionBase,
                outcome,
                unresolvedRequirementIds: ['r-001'],
                errors: [
                  { code: 'EVALUATOR_FAILED', message: 'provider error' },
                ],
                remediation: [
                  {
                    action: 'retry_transition',
                    phaseAttemptId: 'phase-attempt-001',
                  },
                ],
              };

      expect(AdmissionDecisionRecordV1Schema.parse(decision).outcome).toBe(
        outcome,
      );
    }
  });

  it('AdmissionAlgebra_WaiverEvents_AreExhaustive', () => {
    const common = {
      contractVersion: '1.0',
      waiverId: 'waiver-001',
      actor,
      authorization,
      recordedAt: AT,
    };

    const events = [
      {
        ...common,
        event: 'issued',
        rationale: 'time-bounded exception',
        scope: { kind: 'phase-attempt', phaseAttemptId: 'pa-001' },
        subjectDigest: digest(),
        expiresAt: '2026-07-22T19:00:00.000Z',
        waivedRequirementIds: ['requirement-001'],
        policyId: 'policy-001',
        policyDigest: digest(SHA256_B),
      },
      { ...common, event: 'revoked', reason: 'no longer required' },
      {
        ...common,
        event: 'superseded',
        supersededByWaiverId: 'waiver-002',
        reason: 'scope narrowed',
      },
    ] as const;

    const parsedEvents = events.map(
      (e) => WaiverProvenanceV1Schema.parse(e).event,
    );
    expect(parsedEvents).toEqual(['issued', 'revoked', 'superseded']);
  });

  it('AdmissionAlgebra_StableIdSchema_RejectsMalformedIdentities', () => {
    const invalid = [
      '',
      '  ',
      'has space',
      '../path',
      '.starts-with-dot',
      '-starts-with-hyphen',
      'a'.repeat(257),
    ];

    for (const id of invalid) {
      expect(
        RequirementIdSchema.safeParse(id).success,
        `"${id}" should be rejected`,
      ).toBe(false);
    }
  });
});
