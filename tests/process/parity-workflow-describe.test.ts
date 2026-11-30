import { vi, describe, it, expect } from 'vitest';
import { runCli } from '../helpers/cli-runner.js';
import { seedEvents, seedWorkflowStart, withSeedStore } from '../helpers/seed-workflow.js';
import { withHermeticEnv } from '../helpers/hermetic.js';
import { normalize } from '../helpers/normalizers.js';
import { PARITY_CONTRACT, assertParity } from '../helpers/parity-contract.js';

vi.mock('bun:sqlite', () => import('../../src/storage/__shims__/bun-sqlite-node.js'));

describe('workflow inspection command aliases', () => {
  it('inspect_and_describe_read_the_same_history', async () => {
    await withHermeticEnv(async (env) => {
      const featureId = `parity-describe-${env.testId.slice(0, 8)}`;
      await withSeedStore(env.stateDir, async (store) => {
        await seedWorkflowStart(store, featureId, { workflowType: 'feature' });
        await seedEvents(store, featureId, [
          { type: 'task.assigned', data: { taskId: 't1', title: 'Task 1' } },
          { type: 'task.assigned', data: { taskId: 't2', title: 'Task 2' } },
        ]);
      });
      const results = await Promise.all([
        runCli({ args: ['describe', '-f', featureId, '--json'] }),
        runCli({ args: ['view', 'inspect', '--feature-id', featureId, '--json'] }),
      ]);
      expect(results.map(result => result.exitCode)).toEqual([0, 0]);
      const [canonical, grouped] = results.map(result => normalize(JSON.parse(result.stdout)));
      const spec = PARITY_CONTRACT.find(entry => entry.action === 'view.inspect');
      expect(spec).toBeDefined();
      assertParity(canonical, grouped, spec!);
      expect(JSON.parse(results[0]!.stdout).data).toMatchObject({ featureId, taskProgress: { total: 2 } });
    });
  }, 30_000);
});
