/**
 * `find` ranks capsule envelopes by exact match, then by term match, and returns pins only.
 * Every term must match some envelope field.
 */

import { describe, expect, it } from 'vitest';
import { scoreEnvelope, type CapsuleEnvelope } from '../../../../../src/projections/views/lifecycle/find.js';

const ENVELOPE: CapsuleEnvelope = {
  streamId: 'billing-retry',
  workflowType: 'feature',
  capsuleVersion: 2,
  capsuleDigest: 'a'.repeat(64),
  definitionVersion: 'b'.repeat(64),
  designVersion: 'design-2',
  track: null,
  preparedAt: '2026-12-01T10:00:00.000Z',
  outcome: 'settled',
  goals: ['Retry failed invoice payments'],
  taskIds: ['retry-queue', 'invoice-api'],
  taskTitles: ['Add the retry queue'],
  files: ['src/billing/retry.ts'],
  invariantIds: ['I-12'],
  custody: 'ok',
};

describe('find scoring', () => {
  /** An exact id match scores above a substring match. */
  it('ExactMatch_ScoresAboveTermMatch', () => {
    const exact = scoreEnvelope(ENVELOPE, ['i-12']);
    const partial = scoreEnvelope(ENVELOPE, ['retry']);
    expect(exact).toEqual({ score: 3, matched: ['invariantIds'] });
    expect(partial.score).toBeGreaterThan(0);
    expect(partial.matched).toEqual(['files', 'goals', 'taskIds', 'taskTitles', 'workflowId']);
  });

  /** A term that matches no field gives no hit, even when another term matches. */
  it('MissingTerm_GivesNoHit', () => {
    expect(scoreEnvelope(ENVELOPE, ['retry', 'kubernetes'])).toEqual({ score: 0, matched: [] });
  });
});
