import { describe, expect, it } from 'vitest';
import { buildValidatedEvent } from '../../../src/events/event-factory.js';
import {
  EVENT_DATA_SCHEMAS,
  EVENT_EMISSION_REGISTRY,
  EventTypes,
  INTERNAL_ADMISSION_EVENT_TYPES,
} from '../../../src/events/schemas.js';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const AT = '2026-07-21T20:00:00.000Z';
const digest = (value = SHA_A) => ({ algorithm: 'sha256', value });

const subject = {
  kind: 'task',
  taskId: 'task-003',
  digest: digest(),
} as const;

const evidence = {
  contractVersion: '1.0',
  kind: 'gate',
  evidenceId: 'evidence-003',
  requirementId: 'requirement-003',
  phaseAttemptId: 'phase-attempt-003',
  subject,
  producer: {
    producerId: 'producer.gate-runner',
    providerRef: 'provider.typecheck',
    providerVersion: '1.0',
    invocationId: 'invocation-003',
  },
  policyId: 'policy-003',
  policyDigest: digest(),
  contentDigest: digest(SHA_B),
  createdAt: AT,
  verdict: 'pass',
} as const;

const data = { eventVersion: '1.0', evidence } as const;
const type = 'admission.evidence-recorded';

describe('internal admission evidence schema', () => {
  it('AdmissionEvents_AllPayloads_RoundTripThroughRealRegistry', () => {
    expect(INTERNAL_ADMISSION_EVENT_TYPES).toEqual([type]);
    expect(EventTypes).toContain(type);
    expect(EVENT_EMISSION_REGISTRY[type]).toBe('auto');

    const schema = EVENT_DATA_SCHEMAS[type];
    expect(schema?.parse(JSON.parse(JSON.stringify(data)))).toEqual(data);
    expect(buildValidatedEvent('admission-evidence', 1, { type, data }).data).toEqual(data);
  });

  it('AdmissionEvents_MalformedPayload_IsRejected', () => {
    expect(() => buildValidatedEvent('admission-evidence', 1, {
      type,
      data: { ...data, evidence: { ...evidence, contentDigest: undefined } },
    })).toThrow();
  });
});
