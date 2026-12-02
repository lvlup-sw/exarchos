import { vi, describe, it, expect } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { seedEvents, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';
import { withHermeticEnv } from '../helpers/hermetic.js';
import { normalize } from '../helpers/normalizers.js';
import { PARITY_CONTRACT, assertParity } from '../helpers/parity-contract.js';

vi.mock('bun:sqlite', () => import('../helpers/fixtures/bun-sqlite-node.js'));

describe('workflow inspection reads', () => {
  it('inspect_flag_forms_read_the_same_history', async () => {
    await withHermeticEnv(async (env) => {
      const featureId = `parity-describe-${env.testId.slice(0, 8)}`;
      await withSeedStore(env.stateDir, async (store) => {
        await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
        await seedEvents(store, featureId, [
          { type: 'task.assigned', data: { taskId: 't1', title: 'Task 1' } },
          { type: 'task.assigned', data: { taskId: 't2', title: 'Task 2' } },
        ]);
      });
      const childEnv = {
        HOME: env.homeDir,
        USERPROFILE: env.homeDir,
        WORKFLOW_STATE_DIR: env.stateDir,
        REMIT_STATE_DIR: env.stateDir,
      };
      const results = await Promise.all([
        runCli({ args: ['inspect', '-f', featureId, '--json'], env: childEnv, cwd: env.gitDir }),
        runCli({ args: ['inspect', '--feature-id', featureId, '--json'], env: childEnv, cwd: env.gitDir }),
      ]);
      expect(results.map(result => result.exitCode)).toEqual([0, 0]);
      const [canonical, grouped] = results.map(result => normalize(JSON.parse(result.stdout)));
      const spec = PARITY_CONTRACT.find(entry => entry.action === 'view.inspect');
      expect(spec).toBeDefined();
      assertParity(canonical, grouped, spec!);
      expect(JSON.parse(results[0]!.stdout).data).toMatchObject({ featureId, taskProgress: { total: 2 } });
    });
  }, 30_000);
  it('inspect_cli_time_travel_reads_sequence_diff_and_first_matching_state', async () => {
    await withHermeticEnv(async (env) => {
      const featureId = 'inspect-history';
      await withSeedStore(env.stateDir, async (store) => {
        await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
        await seedEvents(store, featureId, [
          { type: 'task.assigned', data: { taskId: 't.1', title: 'Task 1' } },
          { type: 'task.completed', data: { taskId: 't.1' } },
        ]);
      });
      const childEnv = {
        HOME: env.homeDir,
        USERPROFILE: env.homeDir,
        WORKFLOW_STATE_DIR: env.stateDir,
        REMIT_STATE_DIR: env.stateDir,
      };
      const inspect = async (...args: string[]) => {
        const result = await runCli({
          args: ['inspect', '-f', featureId, '--json', ...args],
          env: childEnv,
          cwd: env.gitDir,
        });
        expect(result.exitCode, result.stderr || result.stdout).toBe(0);
        return JSON.parse(result.stdout);
      };

      const [at, diff, first] = await Promise.all([
        inspect('--at', '2'),
        inspect('--diff', '2..3'),
        inspect('--first-when', 'tasks.t\\.1.status=pending'),
      ]);
      expect(at).toMatchObject({ success: true, data: {
        at: { untilSequence: 2 }, eventCount: 2,
        taskProgress: { tasks: [{ id: 't.1', status: 'pending' }] },
      } });
      expect(diff).toMatchObject({ success: true, data: {
        diff: { changed: { 'tasks.t\\.1.status': { from: 'pending', to: 'complete' } } },
      } });
      expect(first).toMatchObject({ success: true, data: { firstWhen: { match: { sequence: 2 } } } });
    });
  }, 30_000);
});
