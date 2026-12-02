/**
 * The attribution fold rebuilds from event zero and matches a hand count of a fixture stream.
 * The stream has two capsules, a corrective round with a fix cycle, a held batch and a settlement with no claimed executor.
 */

import { describe, expect, it } from 'vitest';
import { WorkflowEventBase, type WorkflowEvent } from '../../../src/events/schemas.js';
import { foldAttribution, UNCLAIMED, UNDETECTED } from '../../../src/projections/attribution.js';

const STREAM = 'attribution-fixture';
const T0 = Date.parse('2026-12-01T10:00:00.000Z');

/** One stored row at `seconds` after the fixture start. */
function row(sequence: number, type: string, seconds: number, data: Record<string, unknown>): WorkflowEvent {
  return WorkflowEventBase.parse({ streamId: STREAM, sequence, type, timestamp: new Date(T0 + seconds * 1000).toISOString(), data });
}

/** The data of one settlement row. */
function settled(capsuleVersion: number, batchId: string, outcome: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { capsuleVersion, batchId, outcome, ...extra };
}

const CLAUDE = { harness: { id: 'claude', version: '2.1.0' }, models: [{ taskId: 'a', model: 'opus' }, { taskId: 'b', model: 'opus' }] };

const FIXTURE: WorkflowEvent[] = [
  row(1, 'workflow.started', 0, { featureId: STREAM, workflowType: 'feature' }),
  row(2, 'workflow.prepared', 10, { capsuleVersion: 1, workflowType: 'feature', track: null, detectedHarness: 'claude' }),
  row(3, 'execution.settled', 70, settled(1, 'b1', 'corrective-capsule', { executor: CLAUDE })),
  row(4, 'workflow.fix-cycle', 130, {}),
  row(5, 'execution.settled', 130, settled(1, 'b2', 'settled', { executor: CLAUDE })),
  row(6, 'workflow.prepared', 200, { capsuleVersion: 2, workflowType: 'feature', track: null }),
  row(7, 'execution.settled', 230, settled(2, 'b3', 'deviation-pending')),
  row(8, 'execution.settled', 260, settled(2, 'b3', 'settled', { decisionRequired: true })),
];

describe('attribution fold', () => {
  /** Two rows: the claimed claude batches on capsule 1, and the unclaimed batches on capsule 2 with no detected harness. */
  it('FixtureStream_FoldsToTheHandCount', () => {
    const attribution = foldAttribution(FIXTURE);

    expect(attribution.workflowType).toBe('feature');
    expect(attribution.settlements.map((s) => [s.batchId, s.fixCycles, s.decisionRequired, s.prepareToSettleMs])).toEqual([
      ['b1', 0, false, 60_000],
      ['b2', 1, false, 120_000],
      ['b3', 0, true, 30_000],
      ['b3', 0, true, 60_000],
    ]);
    expect(attribution.rows).toEqual([
      {
        claimedHarness: 'claude', claimedVersion: '2.1.0', models: ['opus'], detectedHarness: 'claude',
        workflowType: 'feature', track: null, settlements: 2,
        outcomes: { 'corrective-capsule': 1, settled: 1 }, correctiveRounds: 2, decisionRequired: 0,
        prepareToSettleMs: { count: 2, total: 180_000, max: 120_000 },
      },
      {
        claimedHarness: UNCLAIMED, claimedVersion: null, models: [], detectedHarness: UNDETECTED,
        workflowType: 'feature', track: null, settlements: 2,
        outcomes: { 'deviation-pending': 1, settled: 1 }, correctiveRounds: 0, decisionRequired: 2,
        prepareToSettleMs: { count: 2, total: 90_000, max: 60_000 },
      },
    ]);
  });

  /** The fold reads the log alone, so a shuffled copy of the rows gives the same result. */
  it('ShuffledRows_FoldToTheSameResult', () => {
    expect(foldAttribution([...FIXTURE].reverse())).toEqual(foldAttribution(FIXTURE));
  });
});
