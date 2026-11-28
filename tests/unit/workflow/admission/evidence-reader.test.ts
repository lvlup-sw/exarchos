import { describe, expect, it } from 'vitest';
import { readPersistedEvidence, type PersistedEvidenceSource } from '../../../../src/workflow/admission/evidence-reader.js';

const GATE_DIGEST = { algorithm: 'sha256' as const, value: 'b'.repeat(64) };

/** A schema-valid `admission.evidence-recorded` row, with an overridable subject. */
function gateEvidenceRow(
  operationId: string,
  options?: {
    readonly subject?: Record<string, unknown>;
    readonly artifactRefs?: readonly unknown[];
  },
): { type: string; operationId: string; data: Record<string, unknown> } {
  return {
    type: 'admission.evidence-recorded',
    operationId,
    data: {
      eventVersion: '1.0',
      evidence: {
        contractVersion: '1.0',
        evidenceId: `evidence.${operationId}`,
        requirementId: 'requirement.typecheck',
        phaseAttemptId: 'phase-attempt.1',
        subject: options?.subject ?? { kind: 'task', taskId: 'task.1', digest: GATE_DIGEST },
        producer: {
          producerId: 'producer.gate-runner',
          providerRef: 'provider.static-analysis',
          providerVersion: '1.3.0',
          invocationId: `invocation.${operationId}`,
        },
        policyId: 'policy.transition',
        policyDigest: GATE_DIGEST,
        contentDigest: GATE_DIGEST,
        createdAt: '2026-08-22T00:00:00.000Z',
        kind: 'gate',
        verdict: 'pass',
        ...(options?.artifactRefs === undefined ? {} : { artifactRefs: options.artifactRefs }),
      },
    },
  };
}

/** A single-stream `PersistedEvidenceSource` over a fixed row set. */
function persistedSource(
  rows: readonly { type: string; operationId: string; data: Record<string, unknown> }[],
): PersistedEvidenceSource {
  return {
    query: async (_streamId, filters) =>
      rows.filter(
        (row) =>
          (filters?.type === undefined || row.type === filters.type) &&
          (filters?.operationId === undefined || row.operationId === filters.operationId),
      ),
  };
}

const ARTIFACT_REF = {
  contractVersion: '1.0' as const,
  subject: { kind: 'artifact' as const, artifactId: 'artifact.report-1', digest: GATE_DIGEST },
  mediaType: 'application/json',
  byteLength: 42,
};

describe('readPersistedEvidence — the observation the durable-evidence ensure reads', () => {
  /** The list is empty, not undefined, so a caller that checks `.length` gets one answer for an omitted field and an empty array. */
  it('EvidenceReader_RowWithNoArtifactRefs_ObservesEmptyList', async () => {
    const source = persistedSource([gateEvidenceRow('op-1')]);

    const observed = await readPersistedEvidence(source, {
      streamId: 'feature-x',
      operationId: 'op-1',
      evidenceType: 'gate',
    });

    expect(observed).toHaveLength(1);
    expect(observed[0]?.artifactRefs).toEqual([]);
  });

  it('EvidenceReader_RowWithArtifactRefs_CarriesThemAndTheSubject', async () => {
    const subject = { kind: 'task' as const, taskId: 'task.report', digest: GATE_DIGEST };
    const source = persistedSource([
      gateEvidenceRow('op-2', { subject, artifactRefs: [ARTIFACT_REF] }),
    ]);

    const observed = await readPersistedEvidence(source, {
      streamId: 'feature-x',
      operationId: 'op-2',
      evidenceType: 'gate',
    });

    expect(observed).toHaveLength(1);
    expect(observed[0]?.subject).toEqual(subject);
    expect(observed[0]?.artifactRefs).toEqual([ARTIFACT_REF]);
  });

  /**
   * `EvidenceArtifactReferenceV1Schema` needs an artifact-kind subject. A task
   * subject fails the row-level `safeParse`, so the reader drops the row like
   * any unreadable payload.
   */
  it('EvidenceReader_RowWhoseReferenceNamesANonArtifactSubject_IsDropped', async () => {
    const malformedRef = {
      ...ARTIFACT_REF,
      subject: { kind: 'task', taskId: 'task.wrong-kind', digest: GATE_DIGEST },
    };
    const source = persistedSource([
      gateEvidenceRow('op-3', { artifactRefs: [malformedRef] }),
    ]);

    const observed = await readPersistedEvidence(source, {
      streamId: 'feature-x',
      operationId: 'op-3',
      evidenceType: 'gate',
    });

    expect(observed).toEqual([]);
  });
});
