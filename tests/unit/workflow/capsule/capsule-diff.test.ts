/**
 * The capsule diff groups changes by section, keys items by id and flags each change that weakens the checks.
 * The same two capsules give the same bytes.
 */

import { describe, expect, it } from 'vitest';
import { diffCapsules, type CapsuleDiffScope } from '../../../../src/workflow/capsule/capsule-diff.js';
import type { RemitCapsuleV1 } from '../../../../src/contract/capsule/remit-capsule.js';
import { baseValidCapsule } from '../../../helpers/capsule/remit-capsule-fixtures.js';

const ALL_COVERED: CapsuleDiffScope = {
  coveredTasks: new Set(['task-compile', 'task-verify', 'task-middle']),
  deviationsByTask: new Map([['task-verify', ['dev:1']]]),
};

/** The base capsule with a third task between the two fixture tasks. */
function threeTasks(): RemitCapsuleV1 {
  const capsule = baseValidCapsule();
  capsule.graph.tasks = [capsule.graph.tasks[0]!, { taskId: 'task-middle', title: 'middle task' }, capsule.graph.tasks[1]!];
  return capsule;
}

/** A capsule whose verify task carries an acceptance list. */
function withAcceptance(lines: readonly string[]): RemitCapsuleV1 {
  const capsule = baseValidCapsule();
  const verify = capsule.graph.tasks[1]!;
  capsule.graph.tasks[1] = { ...verify, taskContext: { acceptance: [...lines] } } as unknown as typeof verify;
  return capsule;
}

/** A capsule with one blocking check rule. */
function withRule(effect: 'blocking' | 'advisory'): RemitCapsuleV1 {
  const capsule = baseValidCapsule();
  capsule.settlementContract.invariantPolicy = {
    evaluator: 'invariant-diff-v1',
    scoped: false,
    rules: [{
      id: 'SDLC-3', summary: 'No conflict markers', paths: [], effect,
      source: { kind: 'shipped', reference: 'catalog', digest: 'a'.repeat(64) },
      enforcement: { mode: 'check', tree: '{}' },
    }],
  };
  return capsule;
}

describe('capsule diff', () => {
  /** Two equal capsules give no change, and one pair gives the same bytes twice. */
  it('EqualCapsules_GiveNoChange_AndTheSameBytes', () => {
    const diff = diffCapsules(baseValidCapsule(), baseValidCapsule(), ALL_COVERED);
    expect(diff).toEqual({ sections: {}, flags: [] });
    const changed = diffCapsules(threeTasks(), baseValidCapsule(), ALL_COVERED);
    expect(JSON.stringify(changed)).toBe(JSON.stringify(diffCapsules(threeTasks(), baseValidCapsule(), ALL_COVERED)));
  });

  /** Removing the middle task reports one task removal and leaves the later task unchanged. */
  it('RemovedMiddleTask_ReportsOneRemoval', () => {
    const diff = diffCapsules(threeTasks(), baseValidCapsule(), ALL_COVERED);
    const tasks = (diff.sections.graph ?? []).filter((entry) => entry.path.startsWith('tasks.'));
    expect(tasks).toEqual([expect.objectContaining({ kind: 'removed', path: 'tasks.task-middle', taskId: 'task-middle' })]);
  });

  /** A dropped acceptance line and a dropped verification term each refuse. */
  it('DroppedChecks_AreFlagged', () => {
    const acceptance = diffCapsules(withAcceptance(['a passes', 'b passes']), withAcceptance(['a passes']), ALL_COVERED);
    expect(acceptance.flags).toEqual([expect.objectContaining({ code: 'CHECK_DROPPED', taskId: 'task-verify' })]);

    const after = baseValidCapsule();
    delete after.settlementContract.taskVerification;
    const terms = diffCapsules(baseValidCapsule(), after, ALL_COVERED);
    expect(terms.flags.map((flag) => flag.code)).toContain('CHECK_DROPPED');
  });

  /** A blocking rule that becomes advisory refuses as a weakened policy. */
  it('BlockingRuleMadeAdvisory_IsAWeakenedPolicy', () => {
    const diff = diffCapsules(withRule('blocking'), withRule('advisory'), ALL_COVERED);
    expect(diff.flags).toEqual([expect.objectContaining({ code: 'POLICY_WEAKENED' })]);
  });

  /** A task change that no accepted deviation covers is a scope escape, and a covered change names its deviation. */
  it('ChangeOutsideTheCoveredTasks_IsAScopeEscape', () => {
    const after = baseValidCapsule();
    after.graph.tasks = after.graph.tasks.map((task) => ({ ...task, title: `${task.title} again` }));
    const diff = diffCapsules(baseValidCapsule(), after, { coveredTasks: new Set(['task-verify']), deviationsByTask: new Map([['task-verify', ['dev:1']]]) });
    expect(diff.flags).toEqual([expect.objectContaining({ code: 'SCOPE_ESCAPE', taskId: 'task-compile' })]);
    expect(diff.sections.graph).toContainEqual(expect.objectContaining({ path: 'tasks.task-verify.title', deviationIds: ['dev:1'] }));
  });
});
