import { describe, expect, it } from 'vitest';
import { computeRegistryAdvertisements } from '../../src/action-advertisements.js';

const READ = 'exarchos_view.inspect';
const WRITE = 'exarchos_view.export';
const SUBJECT = { featureId: 'feat-alpha', stream: 'stream-alpha' };
const BASE = {
  subject: SUBJECT,
  evidence: [],
  hsmFacts: { phase: 'plan' },
} as const;

const READ_ONLY = {
  authorizationId: 'authorization-advertise-001',
  posture: 'read-only',
  capabilityIds: ['fs:read'],
  resolverVersion: '1.0',
  resolvedAt: '2026-01-01T00:00:00.000Z',
} as const;

describe('action-contract registry advertisements', () => {
  it('RegistryAdvertisements_WhenReadOnly_AdvertiseTheReadAndDenyTheWrite', () => {
    const ads = computeRegistryAdvertisements({
      actionAdmission: { ...BASE, authorization: READ_ONLY, actionIds: [READ, WRITE] },
    });
    expect(ads.map((ad) => ad.actionId)).toStrictEqual([READ]);
    expect(ads[0]?.subject).toStrictEqual(SUBJECT);
    expect(ads[0]?.digest).toMatchObject({ algorithm: 'sha256', value: expect.stringMatching(/^[a-f0-9]{64}$/) });
  });

  it('RegistryAdvertisements_IndeterminateOrFaultingAuth_AdvertisesNothing', () => {
    const faulting = new Proxy({}, {
      get() { throw new Error('admission evaluation fault'); },
    });
    for (const authorization of [{ posture: 'read-only' }, faulting]) {
      expect(computeRegistryAdvertisements({
        actionAdmission: { ...BASE, authorization, actionIds: [READ] },
      })).toStrictEqual([]);
    }
  });

  it('RegistryAdvertisements_MissingAdmissionFactsOrWriteAuthority_AdvertisesNothing', () => {
    expect(computeRegistryAdvertisements({ phase: 'plan' })).toStrictEqual([]);
    expect(computeRegistryAdvertisements({
      actionAdmission: { ...BASE, actionIds: [WRITE] },
    })).toStrictEqual([]);
  });

  it('RegistryAdvertisements_OnlyRegisteredActionIds_AreCandidates', () => {
    expect(computeRegistryAdvertisements({
      actionAdmission: {
        ...BASE,
        authorization: READ_ONLY,
        actionIds: [READ, 'plan-review', 'retry_with_task', 'divergent_loop'],
      },
    }).map((ad) => ad.actionId)).toStrictEqual([READ]);
  });
});
