/** Reads committed admission evidence for operation-scoped postconditions. */

import { createHash } from 'node:crypto';
import { AdmissionEvidenceRecordedData } from '../../events/schemas.js';
import {
  ADMISSION_EVENT_TYPES,
  ContentDigestV1Schema,
  type ContentDigestV1,
  type EvidenceArtifactReferenceV1,
  type EvidenceSubjectV1,
} from './types.js';

/** Deterministic sha256 content digest of a UTF-8 string. */
export function contentDigestOf(value: string): ContentDigestV1 {
  return ContentDigestV1Schema.parse({
    algorithm: 'sha256',
    value: createHash('sha256').update(value, 'utf8').digest('hex'),
  });
}

/**
 * The store slice a postcondition check needs: one stream, optionally narrowed
 * to an event type and the dispatch that wrote it. `EventStore.query` satisfies
 * this structurally.
 */
export interface PersistedEvidenceSource {
  query(
    streamId: string,
    filters?: { type?: string | undefined; operationId?: string | undefined },
  ): Promise<
    readonly {
      readonly type: string;
      readonly operationId?: string | undefined;
      readonly data?: unknown;
    }[]
  >;
}

/** What a durable-evidence ensure asks the reader to find. */
export interface PersistedEvidenceQuery {
  readonly streamId: string;
  readonly operationId: string;
  readonly evidenceType: string;
}

/** One persisted evidence row that matched the asked type on this operation. */
export interface PersistedEvidenceObservation {
  readonly evidenceType: string;
  readonly operationId: string;
  /**
   * What the row is proof about, so a caller does not re-read the row. A
   * `kind: 'artifact'` subject names the thing under proof, not a blob. Custody
   * keys on `artifactRefs` alone, never on `subject.kind`.
   */
  readonly subject: EvidenceSubjectV1;
  /** Blobs the row names. It is empty when the row names none, never undefined. */
  readonly artifactRefs: readonly EvidenceArtifactReferenceV1[];
}

/**
 * Read persisted evidence records for one operation-scoped ensure.
 *
 * Only committed `admission.evidence-recorded` rows count. The envelope must
 * carry this operationId, and the evidence kind of the payload must match the
 * asked type. The reader drops an unreadable payload because it is not
 * evidence. That drop also covers a bad artifact reference, because the same
 * `safeParse` validates the reference.
 */
export async function readPersistedEvidence(
  source: PersistedEvidenceSource,
  query: PersistedEvidenceQuery,
): Promise<readonly PersistedEvidenceObservation[]> {
  const rows = await source.query(query.streamId, {
    type: ADMISSION_EVENT_TYPES.EVIDENCE_RECORDED,
    operationId: query.operationId,
  });
  const observed: PersistedEvidenceObservation[] = [];
  for (const row of rows) {
    if (row.type !== ADMISSION_EVENT_TYPES.EVIDENCE_RECORDED) continue;
    if (row.operationId !== query.operationId) continue;
    const parsed = AdmissionEvidenceRecordedData.safeParse(row.data);
    if (!parsed.success) continue;
    if (parsed.data.evidence.kind !== query.evidenceType) continue;
    observed.push({
      evidenceType: parsed.data.evidence.kind,
      operationId: query.operationId,
      subject: parsed.data.evidence.subject,
      artifactRefs: parsed.data.evidence.artifactRefs ?? [],
    });
  }
  return observed;
}
