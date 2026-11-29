/**
 * Replay regression for the retired `merge.rollback` event.
 * No code appends `merge.rollback` or `merge.recovered` now, but the data schema of each stays.
 * An old log with `merge.rollback` must still fold to its recovery state in `workflowStateProjection`.
 * `merge.recovered` folds to the same recovery state. Both events preserve the workflow phase.
 */

import { describe, it, expect } from 'vitest';

import type { WorkflowEvent } from '../../../src/events/schemas.js';
import { MergeRollbackData, MergeRecoveredData } from '../../../src/events/schemas.js';
import { workflowStateProjection } from '../../../src/projections/views/workflow-state-projection.js';

const FEATURE_ID = 'feat-replay';
const TASK_ID = 'T1';
const SOURCE_BRANCH = 'feat/x';
const TARGET_BRANCH = 'main';
/**
 * One sha serves as the `rollbackSha` of the old event and the `recoveryPointSha` of the new event.
 * The workflow-state view maps `recoveryPointSha` to `rollbackSha`, so the two events fold to the same value.
 */
const RECOVERY_SHA = 'a'.repeat(40);
const REASON = 'merge-failed' as const;

function makeEvent(
  type: string,
  data: Record<string, unknown>,
  sequence: number,
): WorkflowEvent {
  return {
    streamId: FEATURE_ID,
    sequence,
    timestamp: '2026-07-16T00:00:00.000Z',
    type,
    schemaVersion: '1.0',
    data,
  } as WorkflowEvent;
}

/** The payload of the retired `merge.rollback` event, as old recovery streams hold it. */
const LEGACY_ROLLBACK_DATA = {
  taskId: TASK_ID,
  sourceBranch: SOURCE_BRANCH,
  targetBranch: TARGET_BRANCH,
  rollbackSha: RECOVERY_SHA,
  reason: REASON,
};

/** The payload of `merge.recovered`, the recovery event that the retired merge executor appended. */
const CANONICAL_RECOVERED_DATA = {
  taskId: TASK_ID,
  sourceBranch: SOURCE_BRANCH,
  targetBranch: TARGET_BRANCH,
  recoveryPointSha: RECOVERY_SHA,
  reason: REASON,
};

/** Folds an old stream through the canonical workflow-state projection. */
function foldRecoveryTerminal(
  terminalType: 'merge.rollback' | 'merge.recovered',
  terminalData: Record<string, unknown>,
) {
  const events = [
    makeEvent('workflow.started', { featureId: FEATURE_ID, workflowType: 'feature' }, 1),
    makeEvent('workflow.transition', { from: 'plan', to: 'delegate' }, 2),
    makeEvent('task.completed', { taskId: TASK_ID, worktree: '.wt/T1' }, 3),
    makeEvent(terminalType, terminalData, 4),
  ];
  return events.reduce(workflowStateProjection.apply, workflowStateProjection.init());
}

describe('merge.rollback replay-safety (DR-2, task 006)', () => {
  /** The old payload still parses against the kept `MergeRollbackData` schema, and the view folds it to the recovery state. */
  it('replayFixture_LegacyRollbackEvents_FoldsToIdenticalWorkflowState', () => {
    expect(MergeRollbackData.safeParse(LEGACY_ROLLBACK_DATA).success).toBe(true);

    const folded = foldRecoveryTerminal('merge.rollback', LEGACY_ROLLBACK_DATA);

    expect(folded.mergeOrchestrator).toEqual({
      phase: 'rolled-back',
      taskId: TASK_ID,
      sourceBranch: SOURCE_BRANCH,
      targetBranch: TARGET_BRANCH,
      rollbackSha: RECOVERY_SHA,
      reason: REASON,
    });
    expect(folded.phase).toBe('delegate');
  });

  /**
   * `merge.recovered` validates and folds to the same state as `merge.rollback`.
   * The two payloads share the sha, and a clean recovery has no error detail.
   */
  it('replayFixture_ModernRecoveredEvents_FoldsToSameStateAsLegacyRollback', () => {
    expect(MergeRecoveredData.safeParse(CANONICAL_RECOVERED_DATA).success).toBe(true);

    const legacy = foldRecoveryTerminal('merge.rollback', LEGACY_ROLLBACK_DATA);
    const modern = foldRecoveryTerminal('merge.recovered', CANONICAL_RECOVERED_DATA);

    expect(modern.mergeOrchestrator).toEqual(legacy.mergeOrchestrator);
    expect(modern.phase).toBe(legacy.phase);
  });
});
