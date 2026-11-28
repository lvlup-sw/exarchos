/**
 * Runs competing packaged prepare and settle calls against one private store.
 * A fresh typed prepare compiles compiler 10. The fixture lands each task branch on the integration branch, as a harness does.
 * The settle race lands after the newer pin and before the release. Thus the newer pin keeps the original base, and the integration checkout stays clean.
 * @oracle-sources: The original bundle bytes, segment claims and durable phase rows.
 */
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { textOf } from '../helpers/capsule/prepared-authority.js';
import {
  DRIVER, TASKS, data, makeBarrier, prepareRequest, record,
  settleArgs, typedTasks, withRaceRepository, type RaceRepository,
} from '../helpers/capsule/s6-process-race.js';

const PROCESS_TIMEOUT = 100_000;
const WORKFLOW_TYPE = 'release-check';

function taskFiles(id: string, value: number) {
  const module = `src/${id}.js`;
  return {
    [module]: `export const value = ${value};\n`,
    [`tests/${id}.test.js`]: `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { value } from '../${module}';\ntest('value', () => assert.equal(value, 2));\n`,
  };
}

async function worktree(fixture: RaceRepository, id: string) {
  return fixture.repository.worktreeFor(id, taskFiles(id, 2));
}

function phaseMoveAllowed(changed: boolean, moves: number): boolean {
  return moves === (changed ? 0 : 1);
}

function transitionRows(fixture: RaceRepository) {
  return fixture.ledger().rows.filter(row => row.type === 'workflow.transition');
}

describe('packaged prepared authority', () => {
  it.each([false, true])('Race_NewPinAfterTaskSegment_NoUnsafeMove (changed pin %s)', async changed => {
    await withRaceRepository(async fixture => {
      const request = await prepareRequest(fixture, { workflowType: WORKFLOW_TYPE });
      const first = data((await fixture.cli(request.cli)).envelope);
      expect(first).toMatchObject({ capsule: { provenance: { compilerVersion: 'exarchos-prepare-10' }, graph: { tasks: TASKS.map(taskId => ({ taskId })) }, settlementContract: { requiredResults: TASKS } } });
      const trees = await Promise.all(TASKS.map(id => worktree(fixture, id)));
      const claims = TASKS.map((id, index) => ({ taskId: id, fields: { worktreePath: trees[index], files: [`src/${id}.js`] }, evidence: [] }));
      const hold = await makeBarrier(fixture.controls, 'second-task-integration');
      const args = settleArgs(first.capsuleVersion, claims);
      const pending = fixture.cli(args, { S6_BARRIER: hold.directory });
      void pending.catch(() => undefined);
      try {
        expect(await hold.wait()).toEqual({ tree: trees[1], gate: 'integration-suite' });
        const midway = fixture.ledger();
        const segmentBefore = midway.operations.filter(op => op.key.startsWith('settle-task:'));
        expect(segmentBefore).toHaveLength(1);
        expect(midway.rows.filter(row => row.type === 'task.completed').map(row => row.data?.taskId)).toEqual([TASKS[0]]);
        expect(midway.rows.filter(row => row.type === 'execution.settled')).toEqual([]);
        expect(transitionRows(fixture)).toEqual([]);
        if (changed) {
          await fixture.writePlan(request.bytes.toString() + '\nNewly approved plan text.\n');
          const updated = await prepareRequest(fixture, { workflowType: WORKFLOW_TYPE, mode: 'compile' });
          const next = data((await fixture.cli(updated.cli)).envelope);
          expect(next).toMatchObject({ capsuleVersion: 2, capsule: { provenance: { compilerVersion: 'exarchos-prepare-10' }, graph: { tasks: TASKS.map(taskId => ({ taskId })) }, settlementContract: { requiredResults: TASKS } } });
          await fixture.writePlan(request.bytes.toString());
        }
        for (const id of TASKS) await fixture.git(['merge', '-q', '--no-edit', `task/${id}`]);
        await hold.release();
        const settled = data((await pending).envelope);
        expect(settled).toMatchObject({ outcome: 'settled', acceptedTasks: TASKS });
        const expectedMove = changed ? { kind: 'not-decided', reason: 'prepared-authority-mismatch' } : { kind: 'moved', from: 'build', to: 'verify' };
        expect(settled.phaseMove).toMatchObject(expectedMove);
        const final = fixture.ledger();
        expect(final.operations.filter(op => op.key.startsWith('settle-task:'))).toHaveLength(2);
        expect(final.operations).toContainEqual(segmentBefore[0]);
        expect(final.rows.filter(row => row.type === 'task.completed').map(row => row.data?.taskId)).toEqual(TASKS);
        expect(final.rows.filter(row => row.type === 'execution.settled')).toHaveLength(1);
        expect(phaseMoveAllowed(changed, transitionRows(fixture).length)).toBe(true);
        expect(phaseMoveAllowed(true, 1)).toBe(false);
        const runnerRows = final.rows.filter(row => row.type === 'gate.executed');
        expect(runnerRows.length).toBeGreaterThan(0);
        for (const id of TASKS) {
          const names = runnerRows.filter(row => record(row.data?.details).taskId === id).map(row => row.data?.gateName);
          expect(names.length).toBeGreaterThan(0);
          expect(names).toHaveLength(new Set(names).size);
        }
        const replay = data((await fixture.cli(args)).envelope);
        expect(replay).toEqual(settled);
        const repeated = fixture.ledger();
        expect(repeated.rows).toEqual(final.rows);
        expect(repeated.operations).toEqual(final.operations);
        expect(final.rows.filter(row => row.type === 'phase.entered').at(-1)?.data?.phase)
          .toBe(changed ? 'build' : 'verify');
        expect(final.document).toBeUndefined();
        expect(repeated.document).toBeUndefined();
      } finally {
        await hold.release();
        await Promise.allSettled([pending]);
      }
    }, {
      plan: textOf(typedTasks(TASKS, [TASKS[1]])),
      files: {
        'package.json': JSON.stringify({
          type: 'module', scripts: { lint: 'node -e ""', typecheck: 'node -e ""', 'test:files': 'node --test', 'test:run': 'node scripts/barrier.mjs suite' },
        }),
        'scripts/barrier.mjs': await readFile(DRIVER, 'utf8'),
        ...Object.fromEntries(TASKS.map(id => [`src/${id}.js`, 'export const value = 1;\n'])),
      },
    });
  }, PROCESS_TIMEOUT);
});
