// @oracle-sources: literal key, operation and request digests that the build before the integration subject computed, and the refusals of the request schema
/** The key formulas of harness verification. A task, probe, phase or checkout key keeps its bytes, and an integration key binds each term. */
import { describe, expect, it } from 'vitest';
import {
  VerificationRequest, verificationDigest, verificationKey, verificationOperation,
  type VerificationKeyTerms, type VerificationRequestTerms,
} from '../../../../src/contract/verification/harness-verification.js';

describe('verifier key stability', () => {
  const d = (c: string, n: number) => c.repeat(n);
  const taskSubject = { streamId: 's', phaseAttemptId: 'p', taskId: 't', leafId: 'l', operationId: 'o',
    preparedDigest: d('1', 64), callerDigest: d('2', 64), segmentDigest: d('3', 64), configDigest: d('4', 64), profileDigest: d('5', 64),
    testSelectionDigest: d('6', 64), baseCommit: d('a', 40), headCommit: d('b', 40), blockerHeads: [d('c', 40)] };
  const historical: Record<string, { readonly terms: VerificationKeyTerms & Record<string, unknown>; readonly operation: string; readonly key: string; readonly digest: string }> = {
    task: { terms: { version: 1, operation: 'integration-suite', resourceId: 'r', profileId: 'p', commandDigest: d('c', 64), subject: taskSubject },
      operation: '9aa90a78e0645adf1801be4638328599cd78563a811d59a6225e880d60e325ec',
      key: 'f23af71982a852fac492a33bcbbad3bb4a4a009985dd08cb539e0a99dffe98f8',
      digest: 'ed029508e16fd76b086c615d883f67ff1b1b9d0d32176f8ec10bfa11bb55fe3f' },
    probe: { terms: { version: 1, operation: 'probe', resourceId: 'r', profileId: 'p', subject: taskSubject },
      operation: '2817e3fc3cf5aabe0fd0f1507acff362c72febd434255a3856938ae30ea03c87',
      key: '0ef4248ad3533bd8f98cd4ba7acacd53142b08b588a21ccd9fe6df7ad0e9794e',
      digest: 'b4117acbb6003613ead1c48a2e796aecff96a06f6f569f008dd3559c341fbaac' },
    phase: { terms: { version: 1, operation: 'spec-coverage', resourceId: 'r', profileId: 'p', commandDigest: d('c', 64), selection: { tests: ['tests/a.test.ts'] },
      subject: { scope: 'phase', streamId: 's', phaseAttemptId: 'p', preparedDigest: d('1', 64), configDigest: d('4', 64), profileDigest: d('5', 64),
        testSelectionDigest: d('6', 64), headCommit: d('b', 40) } },
      operation: 'a62a76671d8ca3e48a77c413b100a2ae16371bbf0af5c30349b5ab71e2a99b84',
      key: 'ce2d446d496f6c5d4a9c1275ea47618085de658a36d39fdbe495e4646e217e03',
      digest: 'ccddad457e2d85122b1d1bdef650019a75f149ddb1952ee558886d8cafd7d96e' },
    checkout: { terms: { version: 1, operation: 'lifecycle', resourceId: 'r', profileId: 'p', commandDigest: d('c', 64), subject: { scope: 'checkout', headCommit: d('b', 40) } },
      operation: '15d56deef394a52a0815c9b76ebf97da85cc739c27fc5eddb9dbc582a41608e3',
      key: '2f4f0517bdce30a8efad4a24c47296e0c2df1b73f1bd44df05a981947b821e2b',
      digest: 'b026e9864e54a17fffa19f98f5db4ae0efae385ab1fb78555470a7c9609783f5' },
  };

  /** The task, probe, phase and checkout identities, keys and request digests keep the bytes of the build before the integration subject. */
  it('IntegrationRetry_HistoricalTaskPhaseAndCheckoutKeys_KeepTheirBytes', () => {
    for (const [name, entry] of Object.entries(historical)) {
      const key = verificationKey(entry.terms);
      expect(verificationOperation(entry.terms), name).toBe(entry.operation);
      expect(key, name).toBe(entry.key);
      expect(verificationDigest(VerificationRequest.parse({ ...entry.terms, key })), name).toBe(entry.digest);
    }
  });

  /** An integration key binds each subject field, the resource and the command. Another tip or resource gives another operation and key. */
  it('IntegrationRetry_IntegrationKeyBindsEverySubjectFieldResourceAndCommand', () => {
    const subject: Extract<VerificationKeyTerms['subject'], { scope: 'integration' }> = { scope: 'integration', streamId: 's', phaseAttemptId: 'p', outerOperationId: 'o', ref: 'refs/heads/integration',
      headCommit: d('b', 40), preparedDigest: d('1', 64), configDigest: d('4', 64), profileDigest: d('5', 64), acceptedHeads: [d('a', 40)] };
    const base: VerificationKeyTerms = { operation: 'integration-suite', resourceId: 'r', commandDigest: d('c', 64), subject };
    const variants: VerificationKeyTerms[] = [
      { ...base, subject: { ...subject, headCommit: d('d', 40) } }, { ...base, subject: { ...subject, acceptedHeads: [] } },
      { ...base, subject: { ...subject, outerOperationId: 'other' } }, { ...base, subject: { ...subject, phaseAttemptId: 'q' } },
      { ...base, resourceId: 'other' }, { ...base, commandDigest: d('e', 64) },
    ];
    const operations = new Set([base, ...variants].map(terms => verificationOperation(terms)));
    const keys = new Set([base, ...variants].map(terms => verificationKey(terms)));
    expect(operations.size).toBe(variants.length + 1);
    expect(keys.size).toBe(variants.length + 1);
    expect(() => verificationKey({ operation: 'integration-suite', subject })).toThrow('binds its resource and command');
  });

  /** The integration subject binds at most 64 accepted heads, sorted and unique. A longer, unsorted or repeated list refuses. */
  it('IntegrationRetry_IntegrationSubjectBindsAtMost64SortedUniqueHeads', () => {
    const heads = (count: number) => Array.from({ length: count }, (_, index) => index.toString(16).padStart(40, '0'));
    const request = (acceptedHeads: readonly string[]) => {
      const terms: Extract<VerificationRequestTerms, { operation: 'integration-suite' }> = { version: 1, operation: 'integration-suite', resourceId: 'r',
        profileId: 'p', commandDigest: d('c', 64), subject: { scope: 'integration', streamId: 's', phaseAttemptId: 'p', outerOperationId: 'o',
          ref: 'refs/heads/integration', headCommit: d('b', 40), preparedDigest: d('1', 64), configDigest: d('4', 64), profileDigest: d('5', 64),
          acceptedHeads: [...acceptedHeads] } };
      return VerificationRequest.safeParse({ ...terms, key: verificationKey(terms) }).success;
    };
    expect(request(heads(64))).toBe(true);
    expect(request(heads(65))).toBe(false);
    expect(request([d('b', 40), d('a', 40)])).toBe(false);
    expect(request([d('a', 40), d('a', 40)])).toBe(false);
  });
});
